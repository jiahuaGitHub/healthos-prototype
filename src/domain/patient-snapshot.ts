// Patient snapshot — the assembled, read-only context handed to reasoning and safety.
import type { HealthFact, Person } from "./types.js";
import type { EvidenceSet } from "./knowledge.js";

export interface PatientSnapshot {
  subjectId: string;
  person?: Person;
  facts: HealthFact[];
  /** Structured data-quality signals surfaced to downstream capabilities (DQ-001/002/003). */
  dataQuality: DataQualitySignal[];
  builtAt: string;
}

export type DataQualitySignal =
  | { kind: "unit-unknown"; factId: string; code: string }
  | { kind: "timestamp-unknown"; factId: string; code: string }
  | { kind: "conflicting-facts"; code: string; factIds: string[]; values: unknown[] }
  | { kind: "missing-critical-code"; code: string };

export interface DomainContext {
  domainId: string;
  displayName: string;
  version: string;
  matchedMetrics: string[];
}
