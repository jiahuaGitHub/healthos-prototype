import { HealthOSError } from "../domain/errors.js";
import { newId } from "../domain/ids.js";
import { isQuantity, numericValueOf, codeOf } from "../domain/value-guards.js";
const COLLECTIONS = {
    Observation: "observations",
    Condition: "conditions",
    Symptom: "symptoms",
    MedicationRecord: "medications",
    AllergyRecord: "allergies",
    DietRecord: "diets",
    ActivityRecord: "activities",
    SleepRecord: "sleeps",
};
const DURABLE_EVENT = {
    Observation: "health.observation.recorded",
    Condition: "health.condition.recorded",
    MedicationRecord: "health.medication.recorded",
};
export class HealthDataServiceImpl {
    store;
    bus;
    constructor(store, bus) {
        this.store = store;
        this.bus = bus;
    }
    async recordFact(input) {
        const fact = input.fact;
        if (!fact.subjectId || fact.subjectId !== input.subjectId) {
            throw new HealthOSError("VALIDATION_ERROR", "subjectId required and must match", { subjectId: input.subjectId });
        }
        const collection = COLLECTIONS[fact.kind];
        if (!collection)
            throw new HealthOSError("VALIDATION_ERROR", `unsupported fact kind ${fact.kind}`);
        this.validateFact(fact);
        if (fact.id) {
            const existing = await this.store.get(collection, fact.id);
            if (existing)
                throw new HealthOSError("CONFLICT", `fact ${fact.id} already exists`, { id: fact.id });
        }
        const provenance = [
            {
                id: newId("prov"),
                actorType: input.provenance?.actorType ?? (fact.source.type === "synthetic" ? "system" : "user"),
                actorRef: input.provenance?.actorRef,
                sourceRef: input.provenance?.sourceRef,
                method: input.provenance?.method ?? fact.source.ref ?? fact.source.type,
                recordedAt: new Date().toISOString(),
            },
            ...(fact.provenance ?? []),
        ];
        const now = new Date().toISOString();
        const stored = {
            ...fact,
            id: fact.id || newId("fact"),
            createdAt: fact.createdAt || now,
            updatedAt: now,
            version: 1,
            provenance,
            traceId: input.traceId,
        };
        await this.store.save(collection, stored);
        await this.publishDurable(DURABLE_EVENT[fact.kind], stored, input.traceId);
        return { id: stored.id, subjectId: stored.subjectId, kind: stored.kind, version: stored.version };
    }
    async getFact(id) {
        for (const collection of Object.values(COLLECTIONS)) {
            const rec = await this.store.get(collection, id);
            if (rec)
                return rec;
        }
        return null;
    }
    async queryFacts(query) {
        const all = [];
        for (const [kind, collection] of Object.entries(COLLECTIONS)) {
            if (query.kind && kind !== query.kind)
                continue;
            if (query.kindFilter && !query.kindFilter.includes(kind))
                continue;
            const records = await this.store.query(collection, (r) => {
                if (r.subjectId !== query.subjectId)
                    return false;
                if (query.code && codeOf(r) !== query.code)
                    return false;
                return true;
            });
            all.push(...records);
        }
        all.sort((a, b) => factTime(a).localeCompare(factTime(b)));
        const total = all.length;
        const limit = query.limit ?? 100;
        return { items: all.slice(0, limit), total };
    }
    async buildPatientSnapshot(input) {
        const page = await this.queryFacts({ subjectId: input.subjectId, kindFilter: input.kindFilter });
        const signals = this.computeDataQuality(page.items);
        const person = await this.getPerson(input.subjectId);
        return {
            subjectId: input.subjectId,
            person: person ?? undefined,
            facts: page.items,
            dataQuality: signals,
            builtAt: new Date().toISOString(),
        };
    }
    async amendFact(input) {
        const original = await this.getFact(input.factId);
        if (!original)
            throw new HealthOSError("NOT_FOUND", `fact ${input.factId} not found`, { id: input.factId });
        if (original.subjectId !== input.subjectId) {
            throw new HealthOSError("PERMISSION_DENIED", "fact belongs to another subject");
        }
        const collection = COLLECTIONS[original.kind];
        if (!collection)
            throw new HealthOSError("INTERNAL_ERROR", "unknown collection for fact");
        // Preserve the previous version byte-for-byte in history (AC-D01 / CT-001).
        await this.store.save(`${collection}-history`, original);
        const now = new Date().toISOString();
        const amended = {
            ...input.amended,
            id: original.id,
            subjectId: original.subjectId,
            kind: original.kind,
            createdAt: original.createdAt,
            updatedAt: now,
            version: (original.version ?? 1) + 1,
            status: input.amended.status ?? "amended",
            provenance: [
                ...original.provenance,
                { id: newId("prov"), actorType: "system", method: `amend: ${input.reason ?? "no reason"}`, recordedAt: now },
            ],
            traceId: input.traceId,
        };
        await this.store.save(collection, amended);
        return { id: amended.id, subjectId: amended.subjectId, kind: amended.kind, version: amended.version };
    }
    async revokeFact(input) {
        const fact = await this.getFact(input.factId);
        if (!fact)
            throw new HealthOSError("NOT_FOUND", `fact ${input.factId} not found`);
        if (fact.subjectId !== input.subjectId)
            throw new HealthOSError("PERMISSION_DENIED", "fact belongs to another subject");
        const collection = COLLECTIONS[fact.kind];
        await this.store.save(`${collection}-history`, fact);
        const revoked = {
            ...fact,
            status: "entered-in-error",
            updatedAt: new Date().toISOString(),
            provenance: [
                ...fact.provenance,
                { id: newId("prov"), actorType: "system", method: `revoke: ${input.reason ?? "no reason"}`, recordedAt: new Date().toISOString() },
            ],
        };
        await this.store.save(collection, revoked);
    }
    async registerPerson(person) {
        const existing = await this.getPerson(person.subjectId);
        if (existing)
            return existing;
        const now = new Date().toISOString();
        const stored = {
            ...person,
            id: person.id ?? newId("person"),
            kind: "Person",
            createdAt: now,
            updatedAt: now,
            version: 1,
            status: "active",
            provenance: [],
        };
        await this.store.save("persons", stored);
        return stored;
    }
    async getPerson(subjectId) {
        return this.store.get("persons", subjectId);
    }
    // ---------- internals ----------
    validateFact(fact) {
        if (fact.kind === "Observation") {
            const v = fact.value;
            if (isQuantity(v) && v.unit === undefined) {
                // Explicit unit-unknown, never an invented unit (DQ-001).
                v.unitUnknown = true;
            }
            if (fact.effectiveAt === undefined && fact.effectivePeriod === undefined) {
                // Keep time unknown; do NOT replace with ingestion time (DQ-003).
            }
            if (fact.status !== "registered" && fact.status !== "final") {
                throw new HealthOSError("VALIDATION_ERROR", `invalid observation status ${fact.status}`);
            }
        }
    }
    computeDataQuality(facts) {
        const signals = [];
        for (const f of facts) {
            if (f.kind === "Observation") {
                if (isQuantity(f.value) && f.value.unitUnknown) {
                    signals.push({ kind: "unit-unknown", factId: f.id, code: codeOf(f) });
                }
                if (f.effectiveAt === undefined && f.effectivePeriod === undefined) {
                    signals.push({ kind: "timestamp-unknown", factId: f.id, code: codeOf(f) });
                }
            }
        }
        // Conflict detection: same code, overlapping effective day, different numeric values (DQ-002).
        const byCode = new Map();
        for (const f of facts) {
            if (f.kind !== "Observation")
                continue;
            const code = codeOf(f);
            const list = byCode.get(code) ?? [];
            list.push(f);
            byCode.set(code, list);
        }
        for (const [code, list] of byCode) {
            const groups = new Map();
            for (const f of list) {
                const day = factTime(f).slice(0, 10);
                const g = groups.get(day) ?? [];
                g.push(f);
                groups.set(day, g);
            }
            for (const group of groups.values()) {
                const numeric = group.map((f) => numericValueOf(f)).filter((v) => v !== null);
                const unique = new Set(numeric);
                if (unique.size > 1) {
                    signals.push({
                        kind: "conflicting-facts",
                        code,
                        factIds: group.map((f) => f.id),
                        values: group.map((f) => (f.kind === "Observation" ? f.value : undefined)),
                    });
                }
            }
        }
        return signals;
    }
    async publishDurable(eventType, fact, traceId) {
        if (!eventType)
            return;
        await this.bus.publish({
            eventId: newId("evt"),
            eventType,
            schemaVersion: 1,
            occurredAt: new Date().toISOString(),
            traceId: traceId ?? newId("trace"),
            subjectId: fact.subjectId,
            producer: "health-data-service",
            durability: "durable-domain",
            payload: { factId: fact.id, kind: fact.kind, code: codeOf(fact), source: fact.source.type },
        });
    }
}
/** Effective time of a fact: observation time when present, else creation time (never vice versa). */
function factTime(fact) {
    const effectiveAt = fact.effectiveAt;
    return effectiveAt ?? fact.createdAt;
}
//# sourceMappingURL=health-data.service.js.map