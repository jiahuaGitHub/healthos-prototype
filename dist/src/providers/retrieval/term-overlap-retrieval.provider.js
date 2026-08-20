import { newId } from "../../domain/ids.js";
import { HealthOSError } from "../../domain/errors.js";
const INDEX_VERSION = "term-overlap-v1";
const STOPWORDS = new Set([
    "the", "and", "or", "for", "with", "from", "not", "no", "yes", "are", "was", "were", "this", "that",
    "these", "those", "its", "it", "is", "as", "of", "to", "in", "on", "by", "a", "an", "at", "be", "been",
    "used", "use", "using", "only", "over", "into", "can", "may", "should", "will", "would",
]);
function tokens(text) {
    return text
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length > 2 && !STOPWORDS.has(t));
}
export class TermOverlapRetrievalProvider {
    units = new Map();
    failNext = false;
    async indexEvidence(units) {
        for (const u of units)
            this.units.set(u.id, u);
    }
    async retrieve(input) {
        if (this.failNext) {
            this.failNext = false;
            throw new HealthOSError("PROVIDER_UNAVAILABLE", "retrieval provider simulated failure");
        }
        const queryTokens = new Set([...tokens(input.query), ...(input.keywords ?? []).flatMap(tokens)]);
        const scored = [];
        for (const unit of this.units.values()) {
            const haystack = tokens([unit.claimSummary, unit.exactQuote ?? "", unit.tags?.join(" ") ?? "", unit.applicability?.join(" ") ?? ""].join(" "));
            let score = 0;
            for (const t of queryTokens) {
                if (haystack.includes(t))
                    score += 1;
                if (tokens(unit.claimSummary).includes(t))
                    score += 1; // title-ish boost
            }
            if (score > 0)
                scored.push({ evidence: unit, score });
        }
        scored.sort((a, b) => b.score - a.score);
        const limit = input.limit ?? 10;
        const items = scored.slice(0, limit).map(({ evidence, score }) => ({ evidence, score }));
        const trace = {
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
    setFailNext(willFail) {
        this.failNext = willFail;
    }
    evidenceCount() {
        return this.units.size;
    }
}
export function evidenceUnitToEvidence(unit) {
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
export function syntheticEvidenceId() {
    return newId("ev");
}
//# sourceMappingURL=term-overlap-retrieval.provider.js.map