// JSON-file DataProvider — zero-dependency persistence (ADR-005).
// One JSON file per collection under the data dir; append-rewrite with temp+rename for atomicity.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { DataProvider, StoredRecord } from "../../contracts/providers.contract.js";
import { HealthOSError } from "../../domain/errors.js";

export class JsonFileDataProvider implements DataProvider {
  private readonly dir: string;
  private failNext = false;

  constructor(dataDir: string) {
    this.dir = dataDir;
    mkdirSync(this.dir, { recursive: true });
  }

  private file(collection: string): string {
    return path.join(this.dir, `${collection}.json`);
  }

  private load(collection: string): StoredRecord[] {
    const f = this.file(collection);
    if (!existsSync(f)) return [];
    try {
      const parsed = JSON.parse(readFileSync(f, "utf8"));
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      throw new HealthOSError("INTERNAL_ERROR", `corrupt store file for collection ${collection}`);
    }
  }

  private persist(collection: string, records: StoredRecord[]): void {
    const f = this.file(collection);
    const tmp = `${f}.tmp`;
    writeFileSync(tmp, JSON.stringify(records, null, 2), "utf8");
    renameSync(tmp, f);
  }

  private guard(): void {
    if (this.failNext) {
      this.failNext = false;
      throw new HealthOSError("PROVIDER_UNAVAILABLE", "json-file store simulated failure");
    }
  }

  async save(collection: string, record: StoredRecord): Promise<void> {
    this.guard();
    const records = this.load(collection);
    const idx = records.findIndex((r) => r.id === record.id);
    if (idx >= 0) records[idx] = structuredClone(record);
    else records.push(structuredClone(record));
    this.persist(collection, records);
  }

  async get<T extends StoredRecord>(collection: string, id: string): Promise<T | null> {
    this.guard();
    const rec = this.load(collection).find((r) => r.id === id);
    return rec ? (structuredClone(rec) as T) : null;
  }

  async query<T extends StoredRecord>(collection: string, predicate: (r: T) => boolean): Promise<T[]> {
    this.guard();
    return this.load(collection).filter((r) => predicate(r as T)).map((r) => structuredClone(r) as T);
  }

  async list(collection: string): Promise<StoredRecord[]> {
    this.guard();
    return structuredClone(this.load(collection));
  }

  async delete(collection: string, id: string): Promise<void> {
    this.guard();
    this.persist(collection, this.load(collection).filter((r) => r.id !== id));
  }

  setFailNext(willFail: boolean): void {
    this.failNext = willFail;
  }
}
