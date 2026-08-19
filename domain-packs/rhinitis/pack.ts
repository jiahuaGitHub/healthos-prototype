// RhinitisPack — symptom-type domain, added with ZERO Core changes (Proof A / AC-B01).
import { loadPackManifest } from "../../src/domain/pack-manifest.js";
import type { DomainPack, MetricDefinition, KnowledgeQueryTemplate, AssessmentTemplate, InterventionTemplate } from "../../src/domain/pack.js";
import type { SafetyRule } from "../../src/domain/safety.js";
import type { PatientSnapshot } from "../../src/domain/patient-snapshot.js";

const manifest = loadPackManifest(import.meta.url, "./manifest.yaml");

const METRICS: MetricDefinition[] = [
  {
    metric_id: "rhinitis.symptom_severity",
    reads: ["synthetic_nasal_symptom"],
    display: "Nasal symptom severity (synthetic scale 0–10)",
    compute: (facts) => {
      const s = facts.find((f) => f.code === "synthetic_nasal_symptom")?.numericValue;
      return s ?? null;
    },
    note: "Severity scale itself is synthetic (0-10); interpretation thresholds require medical sources (resource gap).",
  },
];

const KNOWLEDGE_QUERIES: KnowledgeQueryTemplate[] = [
  {
    query_id: "rhinitis.symptom",
    topic: "nasal symptom management",
    keywords: ["nasal", "symptom", "rhinitis", "allergy", "management", "severity"],
    minEvidence: 1,
    evidenceRequired: true,
  },
];

const ASSESSMENTS: AssessmentTemplate[] = [
  { template_id: "rhinitis.assessment", name: "Rhinitis symptom assessment", fields: ["summary", "findings", "uncertainty", "missingInformation"] },
];

const INTERVENTIONS: InterventionTemplate[] = [
  {
    template_id: "rhinitis.symptom.log",
    name: "Log nasal symptoms daily (synthetic placeholder)",
    actions: [
      {
        actionId: "rhinitis.symptom.log",
        kind: "self-monitoring",
        title: "Log nasal symptom severity daily",
        description: "Record synthetic_nasal_symptom severity once per day (synthetic placeholder; no medical claim).",
      },
    ],
    goals: [{ code: "goal.rhinitis.log", description: "Maintain daily nasal symptom log (synthetic)" }],
    synthetic: true,
  },
];

export function createRhinitisPack(): DomainPack {
  return {
    manifest,
    metrics: () => METRICS,
    knowledgeQueries: () => KNOWLEDGE_QUERIES,
    safetyRules: (): SafetyRule[] => [],
    assessmentTemplates: () => ASSESSMENTS,
    interventionTemplates: () => INTERVENTIONS,
    hooks: {
      selectQueries: (snapshot: PatientSnapshot) => {
        const codes = new Set(snapshot.facts.map((f) => (f as { code?: { code?: string } }).code?.code ?? ""));
        return codes.has("synthetic_nasal_symptom") ? ["rhinitis.symptom"] : [];
      },
    },
    selfTests: () => [
      { id: "rhinitis.manifest-valid", run: () => assert(manifest.id === "healthos.domain.rhinitis", "manifest id") },
      { id: "rhinitis.metric-reads-symptom", run: () => assert(METRICS[0].reads.includes("synthetic_nasal_symptom"), "metric reads symptom code") },
      { id: "rhinitis.templates-placeholder-only", run: () => assert(INTERVENTIONS.every((t) => t.synthetic), "templates synthetic placeholders") },
      { id: "rhinitis.no-real-rules", run: () => assert(METRICS.length === 1, "single synthetic metric") },
    ],
  };
}

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(`rhinitis pack self-test failed: ${msg}`);
}
