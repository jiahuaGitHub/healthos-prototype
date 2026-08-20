export class TraceRepository {
    store;
    constructor(store) {
        this.store = store;
    }
    async save(record) {
        await this.store.save("traces", { ...record, id: record.trace_id });
    }
    async get(traceId) {
        return this.store.get("traces", traceId);
    }
}
//# sourceMappingURL=trace-repository.js.map