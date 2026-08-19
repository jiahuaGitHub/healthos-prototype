// ReasoningService contract (06-SERVICE-CONTRACTS.md §4).
import type { PatientSnapshot, DomainContext } from "../domain/patient-snapshot.js";
import type { EvidenceSet } from "../domain/knowledge.js";
import type { Assessment, Finding, ProviderRef, UncertaintyStatement, MissingInformation } from "../domain/assessment.js";
import type { RecommendationDraft } from "../domain/recommendation.js";

export type ReasoningPurpose = "assessment" | "explanation" | "recommendation-draft" | "review";

export interface ReasoningConstraints {
  maxDrafts?: number;
  allowedActionKinds?: string[];
  /** Disallow any draft that would bypass safety (informational; SafetyService holds the real veto). */
  safetyNonBypassable: true;
}

export interface ReasoningRequest {
  traceId: string;
  purpose: ReasoningPurpose;
  patientSnapshot: PatientSnapshot;
  evidence: EvidenceSet;
  domainContext: DomainContext[];
  constraints: ReasoningConstraints;
  /** Pack-owned draft templates resolved by the application for the active domains. */
  templates?: DraftTemplate[];
}

/** Domain-pack-owned draft content; the provider only instantiates it with real refs. */
export interface DraftTemplate {
  domainId: string;
  templateId: string;
  title: string;
  rationale: string;
  actions: import("../domain/recommendation.js").RecommendedAction[];
  evidenceRequirement: { required: boolean; minEvidence: number };
}

export type ReasoningWarningCode =
  | "evidence-insufficient"
  | "unit-unknown"
  | "timestamp-unknown"
  | "conflicting-facts"
  | "provider-degraded";

export interface ReasoningWarning {
  code: ReasoningWarningCode;
  message: string;
}

export interface ReasoningResult {
  provider: ProviderRef;
  summary: string;
  findings: Finding[];
  draftRecommendations: RecommendationDraft[];
  evidenceRefs: string[];
  uncertainty: UncertaintyStatement[];
  missingInformation: MissingInformation[];
  warnings: ReasoningWarning[];
  /** Structured assessment produced alongside drafts. */
  assessment?: Assessment;
}

export interface ReasoningService {
  analyze(input: ReasoningRequest): Promise<ReasoningResult>;
}
