// WeightManagementPack — domain contributions only; no Core changes required to host it.
import { loadPackManifest } from "../../src/domain/pack-manifest.js";
import type { DomainPack, MetricDefinition, KnowledgeQueryTemplate, AssessmentTemplate, InterventionTemplate, PackSelfTest } from "../../src/domain/pack.js";
import type { SafetyRule } from "../../src/domain/safety.js";
import type { PatientSnapshot } from "../../src/domain/patient-snapshot.js";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const manifest = loadPackManifest(import.meta.url, "./manifest.yaml");

const METRICS: MetricDefinition[] = [
  {
    metric_id: "weight.body_mass_index",
    reads: ["body_weight", "body_height"],
    display: "BMI (formula only, no categories)",
    compute: (facts) => {
      const weight = facts.find((f) => f.code === "body_weight")?.numericValue;
      const height = facts.find((f) => f.code === "body_height")?.numericValue;
      if (weight === undefined || height === undefined || height <= 0) return null;
      const h = height / 100;
      return Math.round((weight / (h * h)) * 10) / 10;
    },
    note: "Pure formula kg/m^2. Category thresholds require medical sources (resource gap).",
  },
  {
    metric_id: "weight.body_weight_trend",
    reads: ["body_weight"],
    display: "Weight observations present",
    note: "Trend interpretation requires medical sources (resource gap).",
  },
];

const KNOWLEDGE_QUERIES: KnowledgeQueryTemplate[] = [
  {
    query_id: "weight.general",
    topic: "weight management",
    keywords: ["weight", "management", "physical", "activity", "diet", "nutrition", "monitoring"],
    minEvidence: 1,
    evidenceRequired: true,
  },
];

const ASSESSMENTS: AssessmentTemplate[] = [
  { template_id: "weight.assessment", name: "Weight assessment", fields: ["summary", "findings", "uncertainty", "missingInformation"] },
];

const INTERVENTIONS: InterventionTemplate[] = [
  {
    template_id: "weight.selfmonitoring",
    name: "Track weight weekly (synthetic)",
    actions: [
      {
        actionId: "weight.log",
        kind: "self-monitoring",
        title: "Log body weight weekly",
        description: "Record body_weight once per week (synthetic architecture fixture, not medical advice).",
      },
      {
        actionId: "weight.activity.log",
        kind: "self-monitoring",
        title: "Log physical activity",
        description: "Record physical activity occurrences (synthetic architecture fixture, not medical advice).",
      },
    ],
    goals: [
      { code: "goal.weight.track", description: "Maintain a weekly weight log (synthetic)" },
      { code: "goal.activity.track", description: "Maintain an activity log (synthetic)" },
    ],
    synthetic: true,
  },
];

function loadRules(): SafetyRule[] {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const file = path.join(here, "rules", "safety-rules.json");
  const rules = JSON.parse(readFileSync(file, "utf8")) as SafetyRule[];
  return rules;
}

export function createWeightManagementPack(): DomainPack {
  return {
    manifest,
    metrics: () => METRICS,
    knowledgeQueries: () => KNOWLEDGE_QUERIES,
    safetyRules: () => loadRules(),
    assessmentTemplates: () => ASSESSMENTS,
    interventionTemplates: () => INTERVENTIONS,
    hooks: {
      selectQueries: () => KNOWLEDGE_QUERIES.map((q) => q.query_id),
    },
    selfTests: () => [
      { id: "weight.manifest-valid", run: () => assert(manifest.id === "healthos.domain.weight-management", "manifest id") },
      {
        id: "weight.metric-bmi-formula",
        run: () => {
          const v = METRICS[0].compute?.([
            { code: "body_weight", numericValue: 82.4 },
            { code: "body_height", numericValue: 175 },
          ]) ?? null;
          assert(v !== null && Math.abs(v - 26.9) < 0.2, `bmi formula produced ${v}`);
        },
      },
      { id: "weight.rules-synthetic-only", run: () => assert(loadRules().every((r) => r.synthetic === true), "all weight rules synthetic") },
      { id: "weight.templates-synthetic", run: () => assert(INTERVENTIONS.every((t) => t.synthetic), "templates synthetic") },
    ],
  };
}

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(`weight pack self-test failed: ${msg}`);
}

export function selectWeightQueries(snapshot: PatientSnapshot): string[] {
  const codes = new Set(snapshot.facts.map((f) => (f as { code?: { code?: string } }).code?.code ?? ""));
  return codes.has("body_weight") || codes.has("body_height") ? ["weight.general"] : [];
}
