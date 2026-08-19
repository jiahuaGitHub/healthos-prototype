// Domain Pack contract (09-DOMAIN-PACK-SPEC.md).
// A pack contributes domain content; it never owns infrastructure, safety bypasses, or its own LLM.

import type { PatientSnapshot } from "./patient-snapshot.js";
import type { SafetyRule } from "./safety.js";
import type { EvidenceSet } from "./knowledge.js";

export interface DomainPackManifest {
  id: string;
  version: string;
  status: "experimental" | "stable";
  display_name: string;
  requires: Record<string, string>;
  contributes: {
    terminology: boolean;
    metrics: boolean;
    knowledge_queries: boolean;
    rules: boolean;
    assessments: boolean;
    intervention_templates: boolean;
    workflows: boolean;
    ui_metadata: "optional" | "none";
  };
}

export interface MetricDefinition {
  metric_id: string;
  /** observation codes this metric reads. */
  reads: string[];
  display: string;
  /** pure math formula applied over observation values; returns null when not computable. */
  compute?: (facts: { code: string; numericValue?: number }[]) => number | null;
  /** Formula is a pure definition (e.g., BMI = kg/m^2). Interpretive thresholds need medical sources. */
  note: string;
}

export interface KnowledgeQueryTemplate {
  query_id: string;
  topic: string;
  keywords: string[];
  minEvidence: number;
  evidenceRequired: boolean;
}

export interface AssessmentTemplate {
  template_id: string;
  name: string;
  fields: string[];
}

export interface InterventionTemplate {
  template_id: string;
  name: string;
  actions: { actionId: string; kind: string; title: string; description: string }[];
  goals: { code: string; description: string }[];
  synthetic: boolean;
}

export interface PackSelfTest {
  id: string;
  run: () => Promise<void> | void;
}

export interface DomainPack {
  readonly manifest: DomainPackManifest;
  metrics(): MetricDefinition[];
  knowledgeQueries(): KnowledgeQueryTemplate[];
  safetyRules(): SafetyRule[];
  assessmentTemplates(): AssessmentTemplate[];
  interventionTemplates(): InterventionTemplate[];
  /** Pack-specific hooks executed by application flows. */
  hooks: {
    /** Select which of this pack's knowledge queries apply to the current snapshot. */
    selectQueries?(snapshot: PatientSnapshot): string[];
    /** Produce a draft recommendation from reasoning context (synthetic template only). */
    draftRecommendation?(ctx: {
      snapshot: PatientSnapshot;
      evidence: EvidenceSet;
      domainId: string;
    }): import("./recommendation.js").RecommendationDraft | null;
  };
  selfTests(): PackSelfTest[];
}

export type PackLifecycleStatus = "REGISTERED" | "ACTIVE" | "DRAINING" | "UNLOADED" | "FAILED";

export interface DomainPackDescriptor {
  manifest: DomainPackManifest;
  lifecycle: PackLifecycleStatus;
  activatedAt?: string;
  unloadedAt?: string;
  failure?: string;
}
