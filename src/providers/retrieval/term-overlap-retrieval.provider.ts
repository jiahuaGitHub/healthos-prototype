// Term-overlap RetrievalProvider — zero-dependency retrieval seam (AC-C02, ADR-005).
// Keyword scoring over indexed Evidence units. It is NOT a medical evidence grader;
// vector similarity would also not be (11-MEDICAL-KNOWLEDGE-PACKAGING.md §7).
import type { RetrievalProvider } from "../../contracts/providers.contract.js";
import type { Evidence, EvidenceCandidate, RetrievalTrace } from "../../domain/knowledge.js";
import { newId } from "../../domain/ids.js";
import { HealthOSError } from "../../domain/errors.js";

const INDEX_VERSION = "term-overlap-v1";

const STOPWORDS = new Set([
  "the", "and", "or", "for", "with", "from", "not", "no", "yes", "are", "was", "were", "this", "that",
  "these", "those", "its", "it", "is", "as", "of", "to", "in", "on", "by", "a", "an", "at", "be", "been",
  "used", "use", "using", "only", "over", "into", "can", "may", "should", "will", "would",
]);

function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 2 && !STOPWORDS.has(t));
}

export class TermOverlapRetrievalProvider implements RetrievalProvider {
  private readonly units = new Map<string, Evidence>();
  private failNext = false;

  async indexEvidence(units: Evidence[]): Promise<void> {
    for (const u of units) this.units.set(u.id, u);
  }

  async retrieve(input: {
    query: string;
    keywords?: string[];
    limit?: number;
  }): Promise<{ items: EvidenceCandidate[]; trace: RetrievalTrace }> {
    if (this.failNext) {
      this.failNext = false;
      throw new HealthOSError("PROVIDER_UNAVAILABLE", "retrieval provider simulated failure");
    }
    const queryTokens = new Set([...tokens(input.query), ...(input.keywords ?? []).flatMap(tokens)]);
    const scored: { evidence: Evidence; score: number }[] = [];
    for (const unit of this.units.values()) {
      const haystack = tokens(
        [unit.claimSummary, unit.exactQuote ?? "", unit.tags?.join(" ") ?? "", unit.applicability?.join(" ") ?? ""].join(" ")
      );
      let score = 0;
      for (const t of queryTokens) {
        if (haystack.includes(t)) score += 1;
        if (tokens(unit.claimSummary).includes(t)) score += 1; // title-ish boost
      }
      if (score > 0) scored.push({ evidence: unit, score });
    }
    scored.sort((a, b) => b.score - a.score);
    const limit = input.limit ?? 10;
    const items: EvidenceCandidate[] = scored.slice(0, limit).map(({ evidence, score }) => ({ evidence, score }));
    const trace: RetrievalTrace = {
      query: input.query,
      retrievalMethod: "term-overlap",
      indexVersion: INDEX_VERSION,
      retrievedAt: new Date().toISOString(),
      scoredItems: items.map((i) => ({ evidenceId: i.evidence.id, score: i.score })),
      sourceIds: [...new Set(items.map((i) => i.evidence.sourceId))],
    };
    return { items, trace };
  }

  /** Simulate failure for the next retrieval call (PF-002). */
  setFailNext(willFail: boolean): void {
    this.failNext = willFail;
  }

  evidenceCount(): number {
    return this.units.size;
  }
}

export function evidenceUnitToEvidence(
  unit: {
    evidence_id: string;
    sourceId: string;
    locator?: Evidence["locator"];
    claim_summary: string;
    exact_quote?: string;
    evidence_grade?: string;
    applicability?: string[];
    extraction_method: Evidence["extractionMethod"];
    verified: boolean;
    synthetic?: boolean;
    tags?: string[];
  }
): Evidence {
  return {
    id: unit.evidence_id,
    sourceId: unit.sourceId,
    locator: unit.locator,
    claimSummary: unit.claim_summary,
    exactQuote: unit.exact_quote,
    evidenceGrade: unit.evidence_grade,
    applicability: unit.applicability,
    extractedAt: new Date().toISOString(),
    extractionMethod: unit.extraction_method,
    verified: unit.verified,
    synthetic: unit.synthetic,
    tags: unit.tags,
  };
}

export function syntheticEvidenceId(): string {
  return newId("ev");
}
