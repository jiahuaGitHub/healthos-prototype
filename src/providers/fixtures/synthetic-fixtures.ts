// Synthetic fixture loader (12-SYNTHETIC-PATIENTS.json → domain facts).
// All content is synthetic architecture-test data — never clinical guidance.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { HealthFact, Person, ObservedValue } from "../../domain/types.js";
import type { SafetyRule } from "../../domain/safety.js";
import { newId } from "../../domain/ids.js";

/** Repo root from a module URL, layout-aware (src vs dist). */
export function repoRootOf(metaUrl: string): string {
  const dir = path.dirname(fileURLToPath(metaUrl));
  return dir.includes(`${path.sep}dist${path.sep}`) ? path.resolve(dir, "..", "..", "..", "..") : path.resolve(dir, "..", "..", "..");
}

export interface SyntheticPatientFixture {
  id: string;
  label: string;
  purpose: string[];
  facts: SyntheticFactFixture[];
  test_policy?: { rule_id: string; notice?: string; when?: string; decision: string };
  test_setup?: Record<string, unknown>;
}

interface SyntheticFactFixture {
  type: string;
  code?: string;
  value?: unknown;
  unit?: string | null;
  effectiveAt?: string;
  occurredAt?: string;
  severity?: number;
  scale?: string;
  items?: unknown[];
  source: string;
}

export function loadSyntheticPatients(): SyntheticPatientFixture[] {
  const file = path.join(repoRootOf(import.meta.url), "fixtures", "synthetic", "synthetic-patients.json");
  const parsed = JSON.parse(readFileSync(file, "utf8"));
  return parsed.patients as SyntheticPatientFixture[];
}

export function fixtureToFacts(fixture: SyntheticPatientFixture): HealthFact[] {
  const now = new Date().toISOString();
  const source = { type: "synthetic" as const, ref: `synthetic:${fixture.id}` };
  const facts: HealthFact[] = [];
  for (const f of fixture.facts) {
    // Per-fact source (e.g. synthetic-source-a/b in syn-004) is preserved for provenance tests.
    const factSource = f.source && f.source !== "synthetic" ? { type: "synthetic" as const, ref: f.source } : source;
    const base = {
      id: newId("fact"),
      subjectId: fixture.id,
      createdAt: now,
      updatedAt: now,
      status: "final",
      provenance: [],
      version: 1,
      source: factSource,
      traceId: undefined,
    };
    switch (f.type) {
      case "Observation": {
        let value: ObservedValue;
        if (typeof f.value === "boolean") value = { kind: "boolean", value: f.value };
        else if (typeof f.value === "number") {
          value = { kind: "quantity", value: f.value, unit: f.unit ?? undefined };
        } else value = { kind: "text", text: String(f.value) };
        facts.push({
          ...base,
          kind: "Observation",
          subjectId: fixture.id,
          code: { code: f.code!, system: "synthetic" },
          value,
          effectiveAt: f.effectiveAt,
          status: "final",
        } as HealthFact);
        break;
      }
      case "Symptom": {
        facts.push({
          ...base,
          kind: "Symptom",
          subjectId: fixture.id,
          code: { code: f.code!, system: "synthetic" },
          severity: f.severity,
          scale: f.scale,
        } as HealthFact);
        break;
      }
      case "DietRecord": {
        facts.push({
          ...base,
          kind: "DietRecord",
          subjectId: fixture.id,
          occurredAt: f.occurredAt,
          items: (f.items ?? []) as import("../../domain/types.js").DietItem[],
        } as HealthFact);
        break;
      }
      default:
        throw new Error(`unsupported fixture fact type ${f.type}`);
    }
  }
  return facts;
}

export function fixturePerson(fixture: SyntheticPatientFixture): Person {
  const now = new Date().toISOString();
  return {
    id: newId("person"),
    kind: "Person",
    subjectId: fixture.id,
    displayName: fixture.label,
    createdAt: now,
    updatedAt: now,
    status: "active",
    provenance: [],
    version: 1,
  };
}

export function fixtureToSafetyRule(fixture: SyntheticPatientFixture): SafetyRule | null {
  const p = fixture.test_policy;
  if (!p || p.rule_id !== "test.block.synthetic") return null;
  return {
    rule_id: p.rule_id,
    version: "0.1.0",
    status: "draft",
    synthetic: true,
    scope: { domains: ["*"] },
    trigger: { type: "structured-condition", anyObservation: { code: "synthetic_safety_trigger", value: true } },
    decision: "BLOCK",
    message_template: p.notice ?? "Synthetic safety block (architecture test, not medical guidance).",
    category: "test",
    source_requirement: { required: false, evidence_refs: [] },
    review: { medical_review_required: true, review_status: "synthetic-test-only" },
  };
}
