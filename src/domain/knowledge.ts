// Knowledge partition — KnowledgeSource and Evidence (07-DATA-MODEL.md §10–§11, 11-MEDICAL-KNOWLEDGE-PACKAGING.md).

export interface KnowledgeSource {
  id: string;
  title: string;
  publisher?: string;
  sourceType: "guideline" | "consensus" | "systematic-review" | "database" | "drug-label" | "other";
  version?: string;
  publicationDate?: string;
  jurisdiction?: string[];
  applicability?: string[];
  uri?: string;
  ingestedAt: string;
  checksum?: string;
  status: "active" | "superseded" | "retired" | "draft";
  /** false unless a real technical+medical verification was performed. Synthetic fixtures stay false. */
  verified: boolean;
}

export interface EvidenceLocator {
  page?: number;
  section?: string;
  paragraph?: string;
  anchor?: string;
}

export interface Evidence {
  id: string;
  sourceId: string;
  locator?: EvidenceLocator;
  claimSummary: string;
  exactQuote?: string;
  evidenceGrade?: string;
  applicability?: string[];
  extractedAt: string;
  extractionMethod: "manual" | "parser" | "model-assisted";
  verified: boolean;
  /** Explicit marker: this unit is a synthetic architecture fixture, not medical guidance. */
  synthetic?: boolean;
  tags?: string[];
}

export interface RetrievalTrace {
  query: string;
  retrievalMethod: string;
  indexVersion: string;
  retrievedAt: string;
  scoredItems: { evidenceId: string; score: number }[];
  sourceIds: string[];
}

export type EvidenceCompleteness = "unknown" | "partial" | "sufficient-for-request";

export interface EvidenceCandidate {
  evidence: Evidence;
  score: number;
}

export interface EvidenceSet {
  query: string;
  items: EvidenceCandidate[];
  retrievalTrace: RetrievalTrace;
  completeness: EvidenceCompleteness;
}
