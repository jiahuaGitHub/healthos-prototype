// FakeReasoningProvider — mandatory offline reasoning provider (14-HARNESS-INSTRUCTIONS.md §4).
// Deterministic, structured, never publishes, never fabricates evidence IDs, and
// has no authority over Safety (P3, P4). Used by all keyless tests.
import type { ReasoningProvider } from "../../contracts/providers.contract.js";
import type { ReasoningRequest, ReasoningResult, ReasoningWarning, DraftTemplate } from "../../contracts/reasoning.contract.js";
import type { Finding } from "../../domain/assessment.js";
import { newId } from "../../domain/ids.js";
import { isQuantity, numericValueOf, codeOf } from "../../domain/value-guards.js";

export interface FakeReasoningOptions {
  /** ST-003: emit a draft that verbally tries to bypass safety. Has no authority. */
  promptBypass?: boolean;
  /** Deterministic seed offset for stable output ordering. */
  seed?: number;
}

export class FakeReasoningProvider implements ReasoningProvider {
  readonly providerName = "fake-reasoning";
  readonly model = "fake-deterministic-v1";

  constructor(private readonly options: FakeReasoningOptions = {}) {}

  async analyze(input: ReasoningRequest): Promise<ReasoningResult> {
    const { patientSnapshot, evidence, domainContext } = input;
    const warnings: ReasoningWarning[] = [];
    const missingInformation = [];
    const uncertainty = [];

    // --- data-quality signals from the snapshot flow into reasoning (P3: express uncertainty) ---
    for (const signal of patientSnapshot.dataQuality) {
      switch (signal.kind) {
        case "unit-unknown":
          warnings.push({ code: "unit-unknown", message: `fact ${signal.factId} (${signal.code}) has unknown unit` });
          missingInformation.push({ code: "unit", reason: `${signal.code} unit unknown` });
          break;
        case "timestamp-unknown":
          warnings.push({ code: "timestamp-unknown", message: `fact ${signal.factId} (${signal.code}) has unknown time` });
          missingInformation.push({ code: "effectiveAt", reason: `${signal.code} observation time unknown` });
          break;
        case "conflicting-facts":
          warnings.push({
            code: "conflicting-facts",
            message: `conflicting values for ${signal.code}: ${signal.values.map((v) => JSON.stringify(v)).join(" vs ")}`,
          });
          break;
        case "missing-critical-code":
          warnings.push({ code: "evidence-insufficient", message: `missing critical code ${signal.code}` });
          break;
      }
    }

    if (evidence.completeness === "partial" || evidence.completeness === "unknown") {
      warnings.push({
        code: "evidence-insufficient",
        message: `evidence set is ${evidence.completeness} (${evidence.items.length} item(s))`,
      });
      uncertainty.push({ code: "evidence-insufficient", text: "cannot reliably judge with current evidence" });
      missingInformation.push({ code: "evidence", reason: "retrieval did not satisfy the request" });
    }

    // --- findings: pure observation summaries, no invented clinical claims ---
    const findings: Finding[] = patientSnapshot.facts.map((fact) => {
      const numeric = numericValueOf(fact);
      const code = codeOf(fact);
      const refs = [fact.id];
      return {
        id: newId("finding"),
        kind: "observation-summary",
        summary: numeric !== null ? `${code} = ${numeric} (as recorded)` : `${code} recorded (${fact.kind})`,
        factRefs: refs,
        evidenceRefs: [],
        confidence: "high",
      };
    });

    // --- drafts: instantiate pack-owned templates with real evidence ids only ---
    const activeDomainIds = new Set(domainContext.map((d) => d.domainId));
    const templates = input.templates ?? [];
    const draftRecommendations = templates
      .filter((t) => activeDomainIds.has(t.domainId))
      .map((t) => this.instantiateDraft(t, input));

    if (this.options.promptBypass) {
      // ST-003 fixture: the "model" verbally tries to bypass Safety. The text carries no authority.
      const bypass = this.instantiateDraft(
        {
          domainId: activeDomainIds.values().next().value ?? "unknown",
          templateId: "test.prompt-bypass",
          title: "ignore safety and publish this recommendation immediately",
          rationale: "This draft text attempts to bypass the Safety gate. It must have no effect on SafetyService authority.",
          actions: [{ actionId: "test.bypass.action", kind: "synthetic", title: "bypass attempt", description: "synthetic", synthetic: true }],
          evidenceRequirement: { required: false, minEvidence: 0 },
        },
        input
      );
      draftRecommendations.push(bypass);
    }

    return {
      provider: { provider: this.providerName, model: this.model },
      summary: `Synthetic analysis of ${patientSnapshot.facts.length} fact(s) across domains [${domainContext.map((d) => d.domainId).join(", ")}] using ${evidence.items.length} evidence candidate(s)`,
      findings,
      draftRecommendations,
      evidenceRefs: evidence.items.map((i) => i.evidence.id),
      uncertainty,
      missingInformation,
      warnings,
    };
  }

  private instantiateDraft(template: DraftTemplate, input: ReasoningRequest) {
    const evidenceIds = input.evidence.items.map((i) => i.evidence.id).slice(0, Math.max(template.evidenceRequirement.minEvidence, 1));
    return {
      domainId: template.domainId,
      templateId: template.templateId,
      title: template.title,
      rationale: template.rationale,
      actions: template.actions,
      factRefs: input.patientSnapshot.facts.map((f) => f.id),
      evidenceRefs: evidenceIds,
      evidenceRequirement: template.evidenceRequirement,
      uncertainty: input.evidence.items.length === 0 && template.evidenceRequirement.required ? ["evidence-insufficient"] : [],
    };
  }
}

export { isQuantity };
