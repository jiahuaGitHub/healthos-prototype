// Safety partition (07-DATA-MODEL.md §14, 10-SAFETY-GOVERNANCE.md).

export type SafetyDecisionValue = "PASS" | "WARN" | "BLOCK" | "ESCALATE";

export interface SafetyReason {
  code: string;
  message: string;
  ruleRef?: string;
  severity: "info" | "warning" | "critical";
}

export interface SafetyRuleRef {
  ruleId: string;
  version: string;
  scope: string;
}

export interface RequiredAction {
  code: string;
  label: string;
}

export interface SafetyDecision {
  id: string;
  subjectId: string;
  recommendationId: string;
  decision: SafetyDecisionValue;
  reasons: SafetyReason[];
  matchedRules: SafetyRuleRef[];
  requiredActions: RequiredAction[];
  evidenceRefs: string[];
  evaluatedAt: string;
  policySetVersion: string;
  traceId: string;
  /** How this decision was produced. */
  producedBy: "safety-service" | "publication-gate-failclosed";
}

export interface SafetyRuleTrigger {
  type: "structured-condition";
  /** anyObservation matches when ANY fact of kind Observation has code === code and (value === value if provided). */
  anyObservation?: { code: string; value?: unknown };
  /** allObservationsMissing matches when NO fact with the given code exists. */
  allObservationsMissing?: { code: string };
  /** always matches everything (used by fail-closed and demo rules). */
  always?: boolean;
  /** matches when the draft's evidence requirement is required and evidence set has fewer than minEvidence items. */
  evidenceInsufficient?: { minEvidence: number };
}

export interface SafetyRule {
  rule_id: string;
  version: string;
  status: "draft" | "active" | "superseded" | "retired";
  /** Synthetic marker: true ⇒ architecture-test rule, never medical guidance. */
  synthetic: boolean;
  scope: { domains: string[] };
  trigger: SafetyRuleTrigger;
  decision: SafetyDecisionValue;
  message_template: string;
  category?: string;
  source_requirement: { required: boolean; evidence_refs: string[] };
  review: { medical_review_required: boolean; review_status?: string };
}
