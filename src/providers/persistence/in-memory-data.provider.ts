// In-memory DataProvider — default keyless test store.
import type { DataProvider, StoredRecord } from "../../contracts/providers.contract.js";
import { HealthOSError } from "../../domain/errors.js";

export class InMemoryDataProvider implements DataProvider {
  private readonly stores = new Map<string, Map<string, StoredRecord>>();
  private failNext = false;

  private collection(name: string): Map<string, StoredRecord> {
    let m = this.stores.get(name);
    if (!m) {
      m = new Map();
      this.stores.set(name, m);
    }
    return m;
  }

  async save(collection: string, record: StoredRecord): Promise<void> {
    if (this.failNext) {
      this.failNext = false;
      throw new HealthOSError("PROVIDER_UNAVAILABLE", "in-memory store simulated failure", { collection });
    }
    this.collection(collection).set(record.id, structuredClone(record));
  }

  async get<T extends StoredRecord>(collection: string, id: string): Promise<T | null> {
    if (this.failNext) {
      this.failNext = false;
      throw new HealthOSError("PROVIDER_UNAVAILABLE", "in-memory store simulated failure", { collection });
    }
    const rec = this.collection(collection).get(id);
    return rec ? (structuredClone(rec) as T) : null;
  }

  async query<T extends StoredRecord>(collection: string, predicate: (r: T) => boolean): Promise<T[]> {
    const out: T[] = [];
    for (const rec of this.collection(collection).values()) {
      if (predicate(rec as T)) out.push(structuredClone(rec) as T);
    }
    return out;
  }

  async list(collection: string): Promise<StoredRecord[]> {
    return [...this.collection(collection).values()].map((r) => structuredClone(r));
  }

  async delete(collection: string, id: string): Promise<void> {
    this.collection(collection).delete(id);
  }

  setFailNext(willFail: boolean): void {
    this.failNext = willFail;
  }
}
