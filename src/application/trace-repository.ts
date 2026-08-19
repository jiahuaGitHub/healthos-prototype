// Trace repository (05-ACCEPTANCE-CRITERIA.md Gate I, P9).
import type { DataProvider } from "../contracts/providers.contract.js";

export interface TraceRecord {
  id: string;
  trace_id: string;
  subject_id: string;
  facts: string[];
  evidence: string[];
  domains: string[];
  reasoning_provider: string;
  reasoning_result: string;
  safety_decision: string;
  recommendation_id: string | null;
  intervention_id: string | null;
  createdAt: string;
}

export class TraceRepository {
  constructor(private readonly store: DataProvider) {}

  async save(record: Omit<TraceRecord, "id">): Promise<void> {
    await this.store.save("traces", { ...record, id: record.trace_id } as never);
  }

  async get(traceId: string): Promise<TraceRecord | null> {
    return this.store.get<TraceRecord>("traces", traceId);
  }
}
