// Recommendation partition (07-DATA-MODEL.md §13, 06-SERVICE-CONTRACTS.md §8).

export type RecommendationStatus =
  | "draft"
  | "evidence-bound"
  | "safety-review"
  | "published"
  | "published-with-warning"
  | "blocked"
  | "escalated"
  | "superseded";

export interface RecommendedAction {
  actionId: string;
  kind: string;
  title: string;
  description: string;
  /** true when this action comes from a synthetic template (architecture fixtures only). */
  synthetic: boolean;
  templateRef?: string;
}

export interface Recommendation {
  id: string;
  subjectId: string;
  domainId?: string;
  status: RecommendationStatus;
  title: string;
  rationale: string;
  actions: RecommendedAction[];
  factRefs: string[];
  evidenceRefs: string[];
  assessmentRefs: string[];
  safetyDecisionRef?: string;
  workflowRef?: string;
  createdAt: string;
  traceId: string;
  warnings?: string[];
  version: number;
}

/** Draft produced by a reasoning provider — NOT yet executable (P3). */
export interface RecommendationDraft {
  domainId?: string;
  /** Template id of the pack-owned draft template that produced this draft (traceability). */
  templateId?: string;
  title: string;
  rationale: string;
  actions: RecommendedAction[];
  factRefs: string[];
  evidenceRefs: string[];
  assessmentRefs?: string[];
  /** Structural evidence requirement for this draft. */
  evidenceRequirement: {
    required: boolean;
    minEvidence: number;
  };
  /** Provider-stated uncertainty; Safety and the gate may act on it. */
  uncertainty?: string[];
}
