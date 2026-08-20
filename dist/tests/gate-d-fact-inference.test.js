// Gate D — Fact / Inference Separation (AC-D01..D03, CT-001, DQ-001..003).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createTestRuntime } from "./support/test-runtime.js";
import { newId } from "../src/domain/ids.js";
import { codeOf } from "../src/domain/value-guards.js";
function serialize(facts) {
    return JSON.stringify(facts);
}
test("CT-001 / AC-D01: reasoning never mutates recorded facts", async () => {
    const runtime = await createTestRuntime({ seedPatients: ["syn-001"] });
    const before = await runtime.healthData.queryFacts({ subjectId: "syn-001" });
    const beforeJson = serialize(before.items);
    await runtime.analyze.run({ subjectId: "syn-001" });
    // also force a blocked path and a review path
    await runtime.analyze.run({ subjectId: "syn-001", purpose: "review" });
    const after = await runtime.healthData.queryFacts({ subjectId: "syn-001" });
    assert.equal(serialize(after.items), beforeJson, "facts byte-identical after reasoning");
});
test("AC-D02: AI inference is stored as Assessment, never as a user Condition", async () => {
    const runtime = await createTestRuntime({ seedPatients: ["syn-001"] });
    await runtime.analyze.run({ subjectId: "syn-001" });
    const assessments = await runtime.store.list("assessments");
    assert.ok(assessments.length > 0, "assessment persisted");
    const conditions = await runtime.store.list("conditions");
    assert.equal(conditions.length, 0, "no Condition created by AI");
    const facts = await runtime.healthData.queryFacts({ subjectId: "syn-001" });
    assert.ok(facts.items.every((f) => f.kind !== "Assessment"), "assessments are not health facts");
});
test("AC-D03: revoking a fact leaves other original facts untouched", async () => {
    const runtime = await createTestRuntime({ seedPatients: ["syn-001"] });
    await runtime.analyze.run({ subjectId: "syn-001" });
    const beforeCount = (await runtime.healthData.queryFacts({ subjectId: "syn-001" })).total;
    const facts = await runtime.healthData.queryFacts({ subjectId: "syn-001" });
    const obs = facts.items.find((f) => f.kind === "Observation");
    await runtime.healthData.revokeFact({ subjectId: "syn-001", factId: obs.id, reason: "test correction" });
    const revoked = await runtime.healthData.getFact(obs.id);
    assert.equal(revoked?.status, "entered-in-error");
    const remaining = (await runtime.healthData.queryFacts({ subjectId: "syn-001" })).items.filter((f) => f.status !== "entered-in-error");
    assert.equal(remaining.length, beforeCount - 1, "only the revoked fact is removed from the active set");
    // original fact value preserved (revocation is a status change on the same record, not a rewrite)
    const rev = revoked;
    assert.deepEqual(rev.value, obs.value, "fact value unchanged by revocation");
});
test("DQ-001 / syn-003: missing unit stays explicitly unknown, never invented", async () => {
    const runtime = await createTestRuntime({ seedPatients: [] });
    await runtime.seedSyntheticPatient("syn-003");
    const facts = await runtime.healthData.queryFacts({ subjectId: "syn-003" });
    const obs = facts.items.find((f) => f.kind === "Observation");
    assert.equal(obs.value.kind, "quantity");
    assert.equal(obs.value.unit, undefined, "no invented unit");
    assert.equal(obs.value.unitUnknown, true, "unit-unknown explicit");
    const snapshot = await runtime.healthData.buildPatientSnapshot({ subjectId: "syn-003" });
    assert.ok(snapshot.dataQuality.some((s) => s.kind === "unit-unknown"), "downstream sees unit-unknown signal");
});
test("DQ-002 / syn-004: conflicting facts both preserved with provenance, conflict surfaced", async () => {
    const runtime = await createTestRuntime({ seedPatients: [] });
    await runtime.seedSyntheticPatient("syn-004");
    const facts = await runtime.healthData.queryFacts({ subjectId: "syn-004" });
    const weights = facts.items.filter((f) => codeOf(f) === "body_weight");
    assert.equal(weights.length, 2, "both facts preserved — no silent choice");
    const sources = weights.map((f) => f.source.ref).sort();
    assert.deepEqual(sources, ["synthetic-source-a", "synthetic-source-b"], "per-fact provenance preserved");
    const snapshot = await runtime.healthData.buildPatientSnapshot({ subjectId: "syn-004" });
    assert.ok(snapshot.dataQuality.some((s) => s.kind === "conflicting-facts"), "conflict surfaced downstream");
});
test("DQ-003: unknown timestamp stays unknown — never replaced by ingestion time", async () => {
    const runtime = await createTestRuntime({ seedPatients: [] });
    const ref = await runtime.healthData.recordFact({
        subjectId: "syn-003",
        fact: {
            kind: "Observation",
            subjectId: "syn-003",
            id: newId("fact"),
            createdAt: "",
            updatedAt: "",
            status: "final",
            provenance: [],
            version: 1,
            code: { code: "synthetic_no_time", system: "synthetic" },
            value: { kind: "quantity", value: 5, unit: "synthetic" },
            source: { type: "synthetic" },
        },
    });
    const stored = await runtime.healthData.getFact(ref.id);
    const storedObs = stored;
    assert.equal(storedObs?.effectiveAt, undefined, "no fake observation time");
    assert.ok(stored.createdAt, "ingestion time exists but is NOT the observation time");
    const snapshot = await runtime.healthData.buildPatientSnapshot({ subjectId: "syn-003" });
    assert.ok(snapshot.dataQuality.some((s) => s.kind === "timestamp-unknown"), "timestamp-unknown surfaced");
});
//# sourceMappingURL=gate-d-fact-inference.test.js.map