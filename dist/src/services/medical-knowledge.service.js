import { HealthOSError } from "../domain/errors.js";
import { newId } from "../domain/ids.js";
export class MedicalKnowledgeServiceImpl {
    store;
    retrieval;
    constructor(store, retrieval) {
        this.store = store;
        this.retrieval = retrieval;
    }
    async registerSource(input) {
        const source = {
            ...input.source,
            ingestedAt: new Date().toISOString(),
            status: input.source.status ?? "draft",
        };
        const existing = await this.store.get("knowledge-sources", source.id);
        if (existing) {
            // Update: new version registered; historical recommendations keep old refs (ET-002).
            await this.store.save("knowledge-sources", source);
            return { id: source.id };
        }
        await this.store.save("knowledge-sources", source);
        return { id: source.id };
    }
    async indexSource(input) {
        const source = await this.store.get("knowledge-sources", input.sourceId);
        if (!source)
            throw new HealthOSError("NOT_FOUND", `source ${input.sourceId} not found`, { sourceId: input.sourceId });
        const units = input.evidenceUnits.map((u) => ({
            id: u.evidence_id,
            sourceId: input.sourceId,
            locator: u.locator,
            claimSummary: u.claim_summary,
            exactQuote: u.exact_quote,
            evidenceGrade: u.evidence_grade,
            applicability: u.applicability,
            extractedAt: new Date().toISOString(),
            extractionMethod: u.extraction_method,
            verified: u.verified,
            synthetic: u.synthetic,
            tags: u.tags,
        }));
        for (const unit of units) {
            await this.store.save("evidence", unit);
        }
        await this.retrieval.indexEvidence(units);
        return { jobId: newId("job"), indexed: units.length };
    }
    async retrieve(input) {
        let result;
        try {
            result = await this.retrieval.retrieve({ query: input.query, keywords: input.keywords, limit: input.limit ?? 10 });
        }
        catch (e) {
            if (e instanceof HealthOSError && e.code === "PROVIDER_UNAVAILABLE") {
                return {
                    query: input.query,
                    items: [],
                    retrievalTrace: {
                        query: input.query,
                        retrievalMethod: "term-overlap",
                        indexVersion: "unknown",
                        retrievedAt: new Date().toISOString(),
                        scoredItems: [],
                        sourceIds: [],
                    },
                    completeness: "unknown",
                };
            }
            throw e;
        }
        const minEvidence = input.minEvidence ?? 1;
        const completeness = result.items.length >= minEvidence ? "sufficient-for-request" : "partial";
        return {
            query: input.query,
            items: result.items,
            retrievalTrace: result.trace,
            completeness,
        };
    }
    async getEvidence(id) {
        return this.store.get("evidence", id);
    }
    async getSource(id) {
        return this.store.get("knowledge-sources", id);
    }
    async evidenceCount() {
        return (await this.store.list("evidence")).length;
    }
}
//# sourceMappingURL=medical-knowledge.service.js.map