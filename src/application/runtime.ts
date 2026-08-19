// HealthOSRuntime — composition root (modular monolith, P10).
// Wires providers into services and exposes flows. Builds and runs WITHOUT DeepSeek Harness
// and WITHOUT a live LLM (AC-G03): every dependency is injectable and defaults are offline.
import type { DataProvider, ReasoningProvider, EventBus } from "../contracts/providers.contract.js";
import { InMemoryDataProvider } from "../providers/persistence/in-memory-data.provider.js";
import { JsonFileDataProvider } from "../providers/persistence/json-file-data.provider.js";
import { TermOverlapRetrievalProvider } from "../providers/retrieval/term-overlap-retrieval.provider.js";
import { FakeReasoningProvider } from "../providers/reasoning/fake-reasoning.provider.js";
import { LocalFileKnowledgeSourceProvider } from "../providers/knowledge/local-file-knowledge.provider.js";
import { InProcessEventBus } from "../services/event-bus.js";
import { HealthDataServiceImpl } from "../services/health-data.service.js";
import { MedicalKnowledgeServiceImpl } from "../services/medical-knowledge.service.js";
import { ReasoningServiceImpl } from "../services/reasoning.service.js";
import { SafetyServiceImpl, DataProviderRuleStore, POLICY_VERSION } from "../services/safety.service.js";
import { InterventionServiceImpl } from "../services/intervention.service.js";
import { DomainRegistryServiceImpl } from "../services/domain-registry.service.js";
import { AnalyzeFlow } from "./analyze-flow.js";
import { InterventionFlow } from "./intervention-flow.js";
import { PublicationGate } from "./publication-gate.js";
import { TraceRepository } from "./trace-repository.js";
import { fixtureToFacts, fixturePerson, fixtureToSafetyRule, loadSyntheticPatients } from "../providers/fixtures/synthetic-fixtures.js";
import type { DomainPack } from "../domain/pack.js";
import type { Recommendation } from "../domain/recommendation.js";
import { newId, newTraceId } from "../domain/ids.js";

export interface HealthOSRuntimeOptions {
  dataProvider?: DataProvider;
  reasoningProvider?: ReasoningProvider;
  retrievalProvider?: TermOverlapRetrievalProvider;
  eventBus?: EventBus;
  /** Directory of knowledge source packages (defaults to repo fixtures/synthetic/knowledge). */
  knowledgeSourcesDir?: string;
  /** Enable JSON-file persistence (defaults to in-memory). */
  dataDir?: string;
  /** Auto-load knowledge sources at construction. */
  autoLoadKnowledge?: boolean;
  policySetVersion?: string;
}

export class HealthOSRuntime {
  readonly bus: EventBus;
  readonly store: DataProvider;
  readonly retrieval: TermOverlapRetrievalProvider;
  readonly healthData: HealthDataServiceImpl;
  readonly knowledge: MedicalKnowledgeServiceImpl;
  readonly reasoning: ReasoningServiceImpl;
  readonly safety: SafetyServiceImpl;
  readonly intervention: InterventionServiceImpl;
  readonly registry: DomainRegistryServiceImpl;
  readonly traces: TraceRepository;
  readonly analyze: AnalyzeFlow;
  readonly interventionFlow: InterventionFlow;
  readonly policySetVersion: string;
  private readonly gate: PublicationGate;

  constructor(options: HealthOSRuntimeOptions = {}) {
    this.store = options.dataProvider ?? (options.dataDir ? new JsonFileDataProvider(options.dataDir) : new InMemoryDataProvider());
    this.bus = options.eventBus ?? new InProcessEventBus();
    this.retrieval = options.retrievalProvider ?? new TermOverlapRetrievalProvider();
    this.policySetVersion = options.policySetVersion ?? POLICY_VERSION;

    const ruleStore = new DataProviderRuleStore(this.store);
    this.healthData = new HealthDataServiceImpl(this.store, this.bus);
    this.knowledge = new MedicalKnowledgeServiceImpl(this.store, this.retrieval);
    this.reasoning = new ReasoningServiceImpl(options.reasoningProvider ?? new FakeReasoningProvider(), this.store, this.bus);
    this.safety = new SafetyServiceImpl(this.store, ruleStore);
    this.intervention = new InterventionServiceImpl(this.store, this.bus);
    this.registry = new DomainRegistryServiceImpl(this.store, this.bus);
    this.traces = new TraceRepository(this.store);

    this.gate = new PublicationGate(this.knowledge, async (rec: Recommendation) => {
      await this.store.save("recommendations", rec as never);
    });

    this.analyze = new AnalyzeFlow(
      this.healthData,
      this.knowledge,
      this.reasoning,
      this.safety,
      this.registry,
      this.gate,
      this.traces,
      this.bus,
      this.policySetVersion
    );
    this.interventionFlow = new InterventionFlow(this.intervention, this.healthData, this.store, this.bus, this.traces);

    // AC-H02: outcome.recorded triggers re-evaluation without InterventionService importing the reasoning provider.
    this.bus.subscribe("health.outcome.recorded", async (event) => {
      const subjectId = event.subjectId;
      if (!subjectId) return;
      await this.bus.publish({
        eventId: newId("evt"),
        eventType: "reevaluation.triggered",
        schemaVersion: 1,
        occurredAt: new Date().toISOString(),
        traceId: event.traceId,
        subjectId,
        producer: "runtime",
        durability: "transient-runtime",
        payload: { outcomeId: (event.payload as { outcomeId?: string }).outcomeId },
      });
      await this.analyze.run({ subjectId, purpose: "review", traceId: event.traceId });
    });

    if (options.autoLoadKnowledge !== false) {
      void this.loadKnowledge(options.knowledgeSourcesDir);
    }
  }

  /** Register a Domain Pack (WeightManagementPack, RhinitisPack, ...). */
  async registerDomainPack(pack: DomainPack): Promise<void> {
    await this.registry.register(pack);
    // Contribute domain safety rules to the global SafetyService (09 §4.5).
    for (const rule of pack.safetyRules()) {
      await this.safety.addRule(rule);
    }
  }

  /** Load knowledge source packages (synthetic fixtures in Round 1). */
  async loadKnowledge(sourcesDir?: string): Promise<number> {
    const provider = new LocalFileKnowledgeSourceProvider({ sourcesDir: sourcesDir ?? "fixtures/synthetic/knowledge" });
    const packages = await provider.loadPackages();
    let total = 0;
    for (const pkg of packages) {
      await this.knowledge.registerSource({ source: pkg.source });
      const job = await this.knowledge.indexSource({ sourceId: pkg.source.id, evidenceUnits: pkg.evidenceUnits });
      total += job.indexed;
    }
    return total;
  }

  /** Seed a synthetic patient fixture: person + facts + test policy rule. */
  async seedSyntheticPatient(patientId?: string): Promise<string[]> {
    const fixtures = loadSyntheticPatients();
    const selected = patientId ? fixtures.filter((f) => f.id === patientId) : fixtures;
    const seeded: string[] = [];
    for (const fixture of selected) {
      await this.healthData.registerPerson(fixturePerson(fixture));
      const facts = fixtureToFacts(fixture);
      for (const fact of facts) {
        const ref = await this.healthData.recordFact({ subjectId: fixture.id, fact });
        seeded.push(ref.id);
      }
      const rule = fixtureToSafetyRule(fixture);
      if (rule) await this.safety.addRule(rule);
    }
    return seeded;
  }

  /** Re-run analysis for re-evaluation scenarios (used by IT-003 and the API). */
  async reevaluate(subjectId: string, traceId?: string) {
    return this.analyze.run({ subjectId, purpose: "review", traceId: traceId ?? newTraceId() });
  }
}
