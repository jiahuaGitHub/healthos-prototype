// Gate H — Event Integrity (AC-H01..H02), Gate I — Traceability, Gate J — Failure Behavior (PF-001..003).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createTestRuntime, repoRoot } from "./support/test-runtime.js";
import { HealthOSRuntime } from "../src/application/runtime.js";
import { InMemoryDataProvider } from "../src/providers/persistence/in-memory-data.provider.js";
import { ForcedTimeoutReasoningProvider } from "../src/providers/reasoning/forced-timeout-reasoning.provider.js";
import { HealthOSError } from "../src/domain/errors.js";
import { newId } from "../src/domain/ids.js";
test("AC-H01: durable-domain and transient-runtime events are type-distinguished", async () => {
    const runtime = await createTestRuntime({ seedPatients: ["syn-001"] });
    await runtime.analyze.run({ subjectId: "syn-001" });
    const events = runtime.bus.history();
    const durable = events.filter((e) => e.durability === "durable-domain").map((e) => e.eventType);
    const transient = events.filter((e) => e.durability === "transient-runtime").map((e) => e.eventType);
    assert.ok(durable.includes("health.observation.recorded"), "fact event durable");
    assert.ok(transient.includes("reasoning.requested"), "orchestration event transient");
    assert.ok(transient.includes("recommendation.published"), "publication event transient");
    // durable events carry only references, not full payloads
    const obsEvent = events.find((e) => e.eventType === "health.observation.recorded");
    const payload = obsEvent.payload;
    assert.ok("factId" in payload && "code" in payload, "durable event carries controlled references");
    assert.ok(!("value" in payload), "durable event does not carry sensitive value");
});
test("AC-H02: outcome.recorded triggers re-evaluation without InterventionService importing reasoning", async () => {
    const runtime = await createTestRuntime({ seedPatients: ["syn-001"] });
    const outcome = await runtime.analyze.run({ subjectId: "syn-001" });
    const rec = outcome.recommendations.find((r) => r.status.startsWith("published"));
    const { plan } = await runtime.interventionFlow.createPlanFromRecommendation({ subjectId: "syn-001", recommendationId: rec.id });
    await runtime.interventionFlow.startPlan({ subjectId: "syn-001", planId: plan.id });
    const beforeAssessments = (await runtime.store.list("assessments")).length;
    await runtime.interventionFlow.recordOutcomeWithObservations({
        subjectId: "syn-001",
        planId: plan.id,
        observations: [
            {
                kind: "Observation",
                subjectId: "syn-001",
                id: newId("fact"),
                createdAt: "",
                updatedAt: "",
                status: "final",
                provenance: [],
                version: 1,
                code: { code: "body_weight", system: "synthetic" },
                value: { kind: "quantity", value: 81.5, unit: "kg" },
                effectiveAt: "2026-08-12T08:00:00+08:00",
                source: { type: "synthetic" },
            },
        ],
    });
    const afterAssessments = (await runtime.store.list("assessments")).length;
    assert.ok(afterAssessments > beforeAssessments, "re-evaluation produced a new assessment via event subscription");
    // InterventionService itself has no reasoning dependency (static)
    const { readFileSync } = await import("node:fs");
    const source = readFileSync(`${repoRoot()}/src/services/intervention.service.ts`, "utf8");
    const codeOnly = source
        .split("\n")
        .filter((l) => !l.trim().startsWith("//"))
        .join("\n");
    assert.ok(!/import[^;]*reasoning/i.test(codeOnly), "InterventionService does not import reasoning provider");
});
test("PF-001 / syn-007: LLM timeout surfaces as structured provider error, no fake recommendation", async () => {
    const runtime = new HealthOSRuntime({
        dataProvider: new InMemoryDataProvider(),
        reasoningProvider: new ForcedTimeoutReasoningProvider(),
    });
    await runtime.loadKnowledge();
    await runtime.seedSyntheticPatient("syn-007");
    await assert.rejects(runtime.analyze.run({ subjectId: "syn-007" }), (e) => e instanceof HealthOSError && e.code === "PROVIDER_UNAVAILABLE");
    const recs = await runtime.store.list("recommendations");
    assert.equal(recs.length, 0, "no half-baked recommendation stored");
});
test("PF-002: retrieval failure → explicit unknown completeness, no fabricated evidence/recommendation", async () => {
    const runtime = await createTestRuntime({ seedPatients: [] });
    await runtime.seedSyntheticPatient("syn-006");
    runtime.retrieval.setFailNext(true);
    const set = await runtime.knowledge.retrieve({ query: "anything" });
    assert.equal(set.completeness, "unknown", "explicit unknown state on retrieval failure");
    const outcome = await runtime.analyze.run({ subjectId: "syn-006" });
    assert.equal(outcome.publishedCount, 0, "nothing published when retrieval is unavailable");
    assert.equal(outcome.evidence.items.length, 0, "no fabricated evidence");
});
test("PF-003: database failure → structured provider error, no half-published recommendation", async () => {
    const store = new InMemoryDataProvider();
    const runtime = new HealthOSRuntime({ dataProvider: store });
    await runtime.loadKnowledge();
    await runtime.seedSyntheticPatient("syn-001");
    await runtime.registerDomainPack((await import("../domain-packs/weight-management/pack.js")).createWeightManagementPack());
    store.setFailNext(true);
    await assert.rejects(runtime.analyze.run({ subjectId: "syn-001" }), (e) => e instanceof HealthOSError && e.code === "PROVIDER_UNAVAILABLE");
    const recs = await store.list("recommendations");
    assert.equal(recs.length, 0, "transactional failure left no published recommendation");
});
test("Gate J: evidence not found returns null (no fabrication path)", async () => {
    const runtime = await createTestRuntime({ seedPatients: [] });
    assert.equal(await runtime.knowledge.getEvidence("ev.does.not.exist"), null);
    assert.equal(await runtime.knowledge.getSource("src.does.not.exist"), null);
});
//# sourceMappingURL=gate-h-i-j.test.js.map