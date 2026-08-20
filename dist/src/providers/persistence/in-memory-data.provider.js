import { HealthOSError } from "../../domain/errors.js";
export class InMemoryDataProvider {
    stores = new Map();
    failNext = false;
    collection(name) {
        let m = this.stores.get(name);
        if (!m) {
            m = new Map();
            this.stores.set(name, m);
        }
        return m;
    }
    async save(collection, record) {
        if (this.failNext) {
            this.failNext = false;
            throw new HealthOSError("PROVIDER_UNAVAILABLE", "in-memory store simulated failure", { collection });
        }
        this.collection(collection).set(record.id, structuredClone(record));
    }
    async get(collection, id) {
        if (this.failNext) {
            this.failNext = false;
            throw new HealthOSError("PROVIDER_UNAVAILABLE", "in-memory store simulated failure", { collection });
        }
        const rec = this.collection(collection).get(id);
        return rec ? structuredClone(rec) : null;
    }
    async query(collection, predicate) {
        const out = [];
        for (const rec of this.collection(collection).values()) {
            if (predicate(rec))
                out.push(structuredClone(rec));
        }
        return out;
    }
    async list(collection) {
        return [...this.collection(collection).values()].map((r) => structuredClone(r));
    }
    async delete(collection, id) {
        this.collection(collection).delete(id);
    }
    setFailNext(willFail) {
        this.failNext = willFail;
    }
}
//# sourceMappingURL=in-memory-data.provider.js.map