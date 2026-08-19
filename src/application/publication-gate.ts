// Recommendation publication gate (06 §8, 10 §7, P4/P5).
// Draft → Evidence Binding → SafetyEvaluation → PublishableRecommendation.
// Any code path that skips this gate is an architecture defect.
import type { MedicalKnowledgeService } from "../contracts/medical-knowledge.contract.js";
import type { EvidenceSet } from "../domain/knowledge.js";
import type { Recommendation, RecommendationDraft } from "../domain/recommendation.js";
import type { SafetyDecision } from "../domain/safety.js";
import { HealthOSError } from "../domain/errors.js";
import { newId } from "../domain/ids.js";

export interface PublishDraftInput {
  subjectId: string;
  traceId: string;
  draft: RecommendationDraft;
  safetyDecision: SafetyDecision;
  evidence: EvidenceSet;
  assessmentRefs: string[];
  workflowRef: string;
}

export interface PublishOutcome {
  recommendation: Recommendation;
  published: boolean;
  blockedReason?: string;
}

export class PublicationGate {
  constructor(
    private readonly knowledge: MedicalKnowledgeService,
    private readonly saveRecommendation: (rec: Recommendation) => Promise<void>
  ) {}

  /**
   * Publish a draft ONLY when a valid SafetyDecision exists and evidence integrity holds.
   * Returns a blocked (non-executable) Recommendation when Safety says BLOCK/ESCALATE.
   */
  async publish(input: PublishDraftInput): Promise<PublishOutcome> {
    const { draft, safetyDecision, evidence, subjectId, traceId } = input;

    // AC-E02: publication without a valid Safety decision must be rejected.
    if (!safetyDecision || typeof safetyDecision.decision !== "string") {
      throw new HealthOSError("SAFETY_BLOCKED", "publication requires a valid SafetyDecision", { traceId });
    }
    if (safetyDecision.producedBy === "publication-gate-failclosed") {
      throw new HealthOSError("SAFETY_BLOCKED", "SafetyService unavailable — fail closed", { traceId, reason: safetyDecision.reasons[0]?.message });
    }

    // CT-003 / AC-F02: evidence refs must point to real Evidence records.
    for (const ref of draft.evidenceRefs) {
      const ev = await this.knowledge.getEvidence(ref);
      if (!ev) {
        throw new HealthOSError("EVIDENCE_INSUFFICIENT", `evidence ${ref} does not exist — fabrication refused`, { ref, traceId });
      }
    }

    // ET-001 / AC-E03: required evidence that was not retrieved → evidence-insufficient, no publication.
    if (draft.evidenceRequirement.required && evidence.items.length < draft.evidenceRequirement.minEvidence) {
      throw new HealthOSError("EVIDENCE_INSUFFICIENT", "required evidence not satisfied; refusing to publish", {
        have: evidence.items.length,
        need: draft.evidenceRequirement.minEvidence,
        completeness: evidence.completeness,
        traceId,
      });
    }

    const decision = safetyDecision.decision;
    const status =
      decision === "BLOCK" ? "blocked" : decision === "ESCALATE" ? "escalated" : decision === "WARN" ? "published-with-warning" : "published";

    const recommendation: Recommendation = {
      id: newId("rec"),
      subjectId,
      domainId: draft.domainId,
      status,
      title: draft.title,
      rationale: draft.rationale,
      actions: draft.actions,
      factRefs: draft.factRefs,
      evidenceRefs: draft.evidenceRefs,
      assessmentRefs: input.assessmentRefs,
      safetyDecisionRef: safetyDecision.id,
      workflowRef: input.workflowRef,
      createdAt: new Date().toISOString(),
      traceId,
      warnings: safetyDecision.reasons.filter((r) => r.severity === "warning").map((r) => r.message),
      version: 1,
    };

    if (decision === "BLOCK" || decision === "ESCALATE") {
      // Persist the blocked state so it is auditable (AC-E01: never executable).
      return {
        recommendation,
        published: false,
        blockedReason: safetyDecision.reasons.map((r) => `${r.code}: ${r.message}`).join("; "),
      };
    }
    return { recommendation, published: true };
  }

  /** Persist a recommendation record (published or blocked). */
  async persist(rec: Recommendation): Promise<void> {
    await this.saveRecommendation(rec);
  }
}
