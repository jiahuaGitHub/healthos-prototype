// ReasoningService — the AI capability seam (06 §4, P3).
// Owns no safety authority; provider output is structured so Safety can inspect it independently.
import type { ReasoningService, ReasoningRequest, ReasoningResult } from "../contracts/reasoning.contract.js";
import type { ReasoningProvider, DataProvider, EventBus } from "../contracts/providers.contract.js";
import type { Assessment } from "../domain/assessment.js";
import { newId } from "../domain/ids.js";

export class ReasoningServiceImpl implements ReasoningService {
  constructor(
    private provider: ReasoningProvider,
    private readonly store: DataProvider,
    private readonly bus: EventBus
  ) {}

  /** Swap the provider at runtime (Proof B: same consumer, different provider). */
  setProvider(provider: ReasoningProvider): void {
    this.provider = provider;
  }

  getProviderName(): string {
    return this.provider.providerName;
  }

  async analyze(input: ReasoningRequest): Promise<ReasoningResult> {
    await this.bus.publish({
      eventId: newId("evt"),
      eventType: "reasoning.requested",
      schemaVersion: 1,
      occurredAt: new Date().toISOString(),
      traceId: input.traceId,
      subjectId: input.patientSnapshot.subjectId,
      producer: "reasoning-service",
      durability: "transient-runtime",
      payload: { purpose: input.purpose, domains: input.domainContext.map((d) => d.domainId) },
    });

    const result = await this.provider.analyze(input);

    // Structured assessment persisted as inference — never as a Health Fact (P2, AC-D02).
    const assessment: Assessment = {
      id: newId("assessment"),
      kind: input.purpose,
      subjectId: input.patientSnapshot.subjectId,
      summary: result.summary,
      findings: result.findings,
      sourceType: "ai",
      provider: result.provider,
      evidenceRefs: result.evidenceRefs,
      factRefs: input.patientSnapshot.facts.map((f) => f.id),
      uncertainty: result.uncertainty.map((u) => u.text),
      missingInformation: result.missingInformation,
      createdAt: new Date().toISOString(),
      traceId: input.traceId,
      status: "final",
      version: 1,
    };
    await this.store.save("assessments", assessment as never);

    await this.bus.publish({
      eventId: newId("evt"),
      eventType: "reasoning.completed",
      schemaVersion: 1,
      occurredAt: new Date().toISOString(),
      traceId: input.traceId,
      subjectId: input.patientSnapshot.subjectId,
      producer: "reasoning-service",
      durability: "transient-runtime",
      payload: { assessmentId: assessment.id, draftCount: result.draftRecommendations.length },
    });

    return result;
  }
}
