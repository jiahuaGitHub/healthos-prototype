// HealthDataService contract (06-SERVICE-CONTRACTS.md §2).
import type { HealthFact, Person, ProvenanceRef } from "../domain/types.js";
import type { PatientSnapshot } from "../domain/patient-snapshot.js";

export interface RecordHealthFactInput {
  subjectId: string;
  traceId?: string;
  fact: HealthFact;
  provenance?: Omit<ProvenanceRef, "id" | "recordedAt">;
}

export interface HealthFactRef {
  id: string;
  subjectId: string;
  kind: string;
  version: number;
}

export interface HealthFactQuery {
  subjectId: string;
  kind?: string;
  kindFilter?: string[];
  code?: string;
  from?: string;
  to?: string;
  limit?: number;
}

export interface HealthFactPage {
  items: HealthFact[];
  total: number;
}

export interface PatientSnapshotRequest {
  subjectId: string;
  traceId?: string;
  kindFilter?: string[];
}

export interface AmendHealthFactInput {
  subjectId: string;
  factId: string;
  traceId?: string;
  /** Replaces the live fact; the previous version is preserved as history (amend chain). */
  amended: HealthFact;
  reason?: string;
}

export interface RevokeHealthFactInput {
  subjectId: string;
  factId: string;
  traceId?: string;
  reason?: string;
}

export interface HealthDataService {
  recordFact(input: RecordHealthFactInput): Promise<HealthFactRef>;
  getFact(id: string): Promise<HealthFact | null>;
  queryFacts(query: HealthFactQuery): Promise<HealthFactPage>;
  buildPatientSnapshot(input: PatientSnapshotRequest): Promise<PatientSnapshot>;
  amendFact(input: AmendHealthFactInput): Promise<HealthFactRef>;
  revokeFact(input: RevokeHealthFactInput): Promise<void>;
  registerPerson(person: Person): Promise<Person>;
  getPerson(subjectId: string): Promise<Person | null>;
}
