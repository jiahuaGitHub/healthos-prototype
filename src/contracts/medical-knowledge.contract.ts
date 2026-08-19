// MedicalKnowledgeService contract (06-SERVICE-CONTRACTS.md §3).
import type { Evidence, EvidenceSet, KnowledgeSource } from "../domain/knowledge.js";

export interface RegisterKnowledgeSourceInput {
  source: Omit<KnowledgeSource, "ingestedAt">;
}

export interface KnowledgeSourceRef {
  id: string;
}

export interface IndexKnowledgeSourceInput {
  sourceId: string;
  /** Evidence units to index under this source. */
  evidenceUnits: Array<{
    evidence_id: string;
    locator?: Evidence["locator"];
    claim_summary: string;
    exact_quote?: string;
    evidence_grade?: string;
    applicability?: string[];
    extraction_method: Evidence["extractionMethod"];
    verified: boolean;
    synthetic?: boolean;
    tags?: string[];
  }>;
}

export interface IndexJobRef {
  jobId: string;
  indexed: number;
}

export interface EvidenceQuery {
  query: string;
  domainId?: string;
  keywords?: string[];
  minEvidence?: number;
  evidenceRequired?: boolean;
  limit?: number;
}

export interface MedicalKnowledgeService {
  registerSource(input: RegisterKnowledgeSourceInput): Promise<KnowledgeSourceRef>;
  indexSource(input: IndexKnowledgeSourceInput): Promise<IndexJobRef>;
  retrieve(input: EvidenceQuery): Promise<EvidenceSet>;
  getEvidence(id: string): Promise<Evidence | null>;
  getSource(id: string): Promise<KnowledgeSource | null>;
  /** Internal evidence store size (for tests/audit). */
  evidenceCount(): Promise<number>;
}
