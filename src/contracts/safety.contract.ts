// SafetyService contract (06-SERVICE-CONTRACTS.md §5, 10-SAFETY-GOVERNANCE.md).
import type { PatientSnapshot, DomainContext } from "../domain/patient-snapshot.js";
import type { EvidenceSet } from "../domain/knowledge.js";
import type { RecommendationDraft } from "../domain/recommendation.js";
import type { SafetyDecision, SafetyRule } from "../domain/safety.js";

export interface SafetyEvaluationRequest {
  traceId: string;
  subjectId: string;
  patientSnapshot: PatientSnapshot;
  recommendationDraft: RecommendationDraft;
  evidence: EvidenceSet;
  activeDomains: DomainContext[];
  policySetVersion: string;
}

export interface SafetyRuleStore {
  /** All currently active rules (global + contributed by active packs). */
  activeRules(): Promise<SafetyRule[]>;
  /** Rule set identifier used for auditability. */
  policySetVersion(): Promise<string>;
}

export interface SafetyService {
  evaluate(input: SafetyEvaluationRequest): Promise<SafetyDecision>;
  /** Register a rule (global policy or pack contribution). */
  addRule(rule: SafetyRule): Promise<void>;
  /** Fail-closed guard used by the publication gate when Safety cannot evaluate. */
  failClosedDecision(input: {
    traceId: string;
    subjectId: string;
    recommendationId: string;
    reason: string;
    policySetVersion: string;
  }): SafetyDecision;
}
