// Provider contracts (P6 capability seams).
// Consumers depend on these interfaces, never on provider SDKs.
import type { HealthOSEvent } from "../domain/events.js";
import type { Evidence, EvidenceCandidate, RetrievalTrace } from "../domain/knowledge.js";
import type { ReasoningRequest, ReasoningResult } from "./reasoning.contract.js";

// ---------- persistence ----------
export interface StoredRecord {
  id: string;
}

export interface DataProvider {
  save(collection: string, record: StoredRecord): Promise<void>;
  get<T extends StoredRecord>(collection: string, id: string): Promise<T | null>;
  query<T extends StoredRecord>(collection: string, predicate: (r: T) => boolean): Promise<T[]>;
  list(collection: string): Promise<StoredRecord[]>;
  delete(collection: string, id: string): Promise<void>;
  /** Simulated failure switch for failure-behavior tests (PF-003). */
  setFailNext(willFail: boolean): void;
}

// ---------- retrieval ----------
export interface RetrievalProvider {
  retrieve(input: {
    query: string;
    keywords?: string[];
    limit?: number;
  }): Promise<{ items: EvidenceCandidate[]; trace: RetrievalTrace }>;
  /** Index evidence units by id for scoring. */
  indexEvidence(units: Evidence[]): Promise<void>;
}

// ---------- reasoning provider (AI seam, P3) ----------
export interface ReasoningProvider {
  readonly providerName: string;
  analyze(input: ReasoningRequest): Promise<ReasoningResult>;
}

// ---------- event bus ----------
export interface EventBus {
  publish(event: HealthOSEvent): Promise<void>;
  subscribe<T = unknown>(eventType: string, handler: (event: HealthOSEvent<T>) => void | Promise<void>): () => void;
  /** Audit history of published events. */
  history(): HealthOSEvent[];
}

// ---------- knowledge source provider ----------
export interface KnowledgeSourcePackage {
  source: Omit<import("../domain/knowledge.js").KnowledgeSource, "ingestedAt">;
  evidenceUnits: import("../contracts/medical-knowledge.contract.js").IndexKnowledgeSourceInput["evidenceUnits"];
}

export interface KnowledgeSourceProvider {
  /** Load all knowledge source packages available to this provider. */
  loadPackages(): Promise<KnowledgeSourcePackage[]>;
}
