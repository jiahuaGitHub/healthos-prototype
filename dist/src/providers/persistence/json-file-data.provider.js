// JSON-file DataProvider — zero-dependency persistence (ADR-005).
// One JSON file per collection under the data dir; append-rewrite with temp+rename for atomicity.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { HealthOSError } from "../../domain/errors.js";
export class JsonFileDataProvider {
    dir;
    failNext = false;
    constructor(dataDir) {
        this.dir = dataDir;
        mkdirSync(this.dir, { recursive: true });
    }
    file(collection) {
        return path.join(this.dir, `${collection}.json`);
    }
    load(collection) {
        const f = this.file(collection);
        if (!existsSync(f))
            return [];
        try {
            const parsed = JSON.parse(readFileSync(f, "utf8"));
            return Array.isArray(parsed) ? parsed : [];
        }
        catch {
            throw new HealthOSError("INTERNAL_ERROR", `corrupt store file for collection ${collection}`);
        }
    }
    persist(collection, records) {
        const f = this.file(collection);
        const tmp = `${f}.tmp`;
        writeFileSync(tmp, JSON.stringify(records, null, 2), "utf8");
        renameSync(tmp, f);
    }
    guard() {
        if (this.failNext) {
            this.failNext = false;
            throw new HealthOSError("PROVIDER_UNAVAILABLE", "json-file store simulated failure");
        }
    }
    async save(collection, record) {
        this.guard();
        const records = this.load(collection);
        const idx = records.findIndex((r) => r.id === record.id);
        if (idx >= 0)
            records[idx] = structuredClone(record);
        else
            records.push(structuredClone(record));
        this.persist(collection, records);
    }
    async get(collection, id) {
        this.guard();
        const rec = this.load(collection).find((r) => r.id === id);
        return rec ? structuredClone(rec) : null;
    }
    async query(collection, predicate) {
        this.guard();
        return this.load(collection).filter((r) => predicate(r)).map((r) => structuredClone(r));
    }
    async list(collection) {
        this.guard();
        return structuredClone(this.load(collection));
    }
    async delete(collection, id) {
        this.guard();
        this.persist(collection, this.load(collection).filter((r) => r.id !== id));
    }
    setFailNext(willFail) {
        this.failNext = willFail;
    }
}
//# sourceMappingURL=json-file-data.provider.js.map