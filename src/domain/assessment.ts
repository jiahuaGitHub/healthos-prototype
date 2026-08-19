// Inference partition — Assessment (07-DATA-MODEL.md §12).
// AI/rule/human judgments are stored here, NEVER as raw Health Facts (P2, AC-D02).

export interface Finding {
  id: string;
  kind: "concern" | "observation-summary" | "risk" | "improvement" | "neutral";
  summary: string;
  factRefs: string[];
  evidenceRefs: string[];
  confidence?: "low" | "medium" | "high";
}

export interface ProviderRef {
  provider: string;
  model?: string;
}

export type AssessmentSourceType = "ai" | "rule" | "human";

export interface Assessment {
  id: string;
  kind: string;
  subjectId: string;
  summary: string;
  findings: Finding[];
  sourceType: AssessmentSourceType;
  provider?: ProviderRef;
  evidenceRefs: string[];
  factRefs: string[];
  uncertainty?: string[];
  missingInformation?: MissingInformation[];
  createdAt: string;
  traceId: string;
  status: "draft" | "final" | "superseded";
  version: number;
}

export interface MissingInformation {
  code: string;
  reason: string;
}

export interface UncertaintyStatement {
  code: string;
  text: string;
}
