// MedicalKnowledgeService — evidence ingestion, indexing and retrieval (06 §3, 11).
import type { MedicalKnowledgeService, RegisterKnowledgeSourceInput, KnowledgeSourceRef, IndexKnowledgeSourceInput, IndexJobRef, EvidenceQuery } from "../contracts/medical-knowledge.contract.js";
import type { DataProvider, RetrievalProvider } from "../contracts/providers.contract.js";
import type { Evidence, EvidenceSet, KnowledgeSource } from "../domain/knowledge.js";
import { HealthOSError } from "../domain/errors.js";
import { newId } from "../domain/ids.js";

export class MedicalKnowledgeServiceImpl implements MedicalKnowledgeService {
  constructor(
    private readonly store: DataProvider,
    private readonly retrieval: RetrievalProvider
  ) {}

  async registerSource(input: RegisterKnowledgeSourceInput): Promise<KnowledgeSourceRef> {
    const source: KnowledgeSource = {
      ...input.source,
      ingestedAt: new Date().toISOString(),
      status: input.source.status ?? "draft",
    };
    const existing = await this.store.get<KnowledgeSource>("knowledge-sources", source.id);
    if (existing) {
      // Update: new version registered; historical recommendations keep old refs (ET-002).
      await this.store.save("knowledge-sources", source as never);
      return { id: source.id };
    }
    await this.store.save("knowledge-sources", source as never);
    return { id: source.id };
  }

  async indexSource(input: IndexKnowledgeSourceInput): Promise<IndexJobRef> {
    const source = await this.store.get<KnowledgeSource>("knowledge-sources", input.sourceId);
    if (!source) throw new HealthOSError("NOT_FOUND", `source ${input.sourceId} not found`, { sourceId: input.sourceId });

    const units: Evidence[] = input.evidenceUnits.map((u) => ({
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
      await this.store.save("evidence", unit as never);
    }
    await this.retrieval.indexEvidence(units);
    return { jobId: newId("job"), indexed: units.length };
  }

  async retrieve(input: EvidenceQuery): Promise<EvidenceSet> {
    let result;
    try {
      result = await this.retrieval.retrieve({ query: input.query, keywords: input.keywords, limit: input.limit ?? 10 });
    } catch (e) {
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

  async getEvidence(id: string): Promise<Evidence | null> {
    return this.store.get<Evidence>("evidence", id);
  }

  async getSource(id: string): Promise<KnowledgeSource | null> {
    return this.store.get<KnowledgeSource>("knowledge-sources", id);
  }

  async evidenceCount(): Promise<number> {
    return (await this.store.list("evidence")).length;
  }
}
