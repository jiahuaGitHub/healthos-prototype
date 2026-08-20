// Gate A — End-to-End Vertical Slice (IT-001, AC-A01..A03) + Gate I traceability.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createTestRuntime } from "./support/test-runtime.js";
import { HealthOSError } from "../src/domain/errors.js";
test("IT-001 / AC-A01: full loop facts, context, evidence, reasoning, safety, recommendation, intervention, outcome, re-evaluation", async () => {
    const runtime = await createTestRuntime({ seedPatients: ["syn-001"] });
    const outcome = await runtime.analyze.run({ subjectId: "syn-001" });
    // reasoning happened via the offline provider
    assert.equal(outcome.reasoning.provider.provider, "fake-reasoning");
    // evidence was retrieved
    assert.ok(outcome.evidence.items.length > 0, "evidence retrieved");
    // at least one recommendation published
    assert.ok(outcome.publishedCount >= 1, `expected a published recommendation, got ${outcome.publishedCount}`);
    const rec = outcome.recommendations.find((r) => r.status.startsWith("published"));
    assert.ok(rec, "a published recommendation exists");
    // AC-A02: one correlation id through the whole chain
    assert.equal(outcome.traceId, rec.traceId);
    for (const d of outcome.safetyDecisions)
        assert.equal(d.traceId, outcome.traceId);
    // AC-A03: recommendation traceable to facts, evidence, provider, safety
    assert.ok(rec.factRefs.length > 0, "factRefs bound");
    assert.ok(rec.evidenceRefs.length > 0, "evidenceRefs bound");
    assert.ok(rec.safetyDecisionRef, "safetyDecisionRef bound");
    const decision = outcome.safetyDecisions.find((d) => d.id === rec.safetyDecisionRef);
    assert.ok(decision, "safety decision exists for recommendation");
    assert.equal(decision.decision, "PASS");
    // intervention chain: plan, start, execution, outcome, re-evaluation
    const { plan } = await runtime.interventionFlow.createPlanFromRecommendation({ subjectId: "syn-001", recommendationId: rec.id });
    assert.equal(plan.status, "draft");
    const started = await runtime.interventionFlow.startPlan({ subjectId: "syn-001", planId: plan.id });
    assert.equal(started.plan.status, "active");
    await runtime.interventionFlow.recordExecution({
        subjectId: "syn-001",
        planId: plan.id,
        actionId: plan.actions[0].actionId,
        status: "done",
    });
    const before = (await runtime.healthData.queryFacts({ subjectId: "syn-001" })).total;
    const { outcome: outcomeRec } = await runtime.interventionFlow.recordOutcomeWithObservations({
        subjectId: "syn-001",
        planId: plan.id,
        observations: [
            {
                kind: "Observation",
                subjectId: "syn-001",
                id: "",
                createdAt: "",
                updatedAt: "",
                status: "final",
                provenance: [],
                version: 1,
                code: { code: "body_weight", system: "synthetic" },
                value: { kind: "quantity", value: 81.9, unit: "kg" },
                effectiveAt: "2026-08-10T08:00:00+08:00",
                source: { type: "synthetic" },
            },
        ],
        summary: "synthetic outcome",
    });
    assert.ok(outcomeRec.observationRefs.length > 0);
    // AC-H02 / IT-003: outcome.recorded triggered re-evaluation (event + second analysis)
    const events = runtime.bus.history().map((e) => e.eventType);
    assert.ok(events.includes("health.outcome.recorded"), "durable outcome event emitted");
    assert.ok(events.includes("reevaluation.triggered"), "re-evaluation workflow triggered by event");
    assert.ok(events.includes("recommendation.published"), "second analysis published via re-evaluation");
    // new observation persisted (facts grew), originals untouched
    const after = (await runtime.healthData.queryFacts({ subjectId: "syn-001" })).total;
    assert.ok(after > before, "outcome observation persisted");
});
test("Gate I: machine-readable trace has the required shape", async () => {
    const runtime = await createTestRuntime({ seedPatients: ["syn-001"] });
    const outcome = await runtime.analyze.run({ subjectId: "syn-001" });
    const t = outcome.trace;
    for (const key of [
        "trace_id",
        "subject_id",
        "facts",
        "evidence",
        "domains",
        "reasoning_provider",
        "reasoning_result",
        "safety_decision",
        "recommendation_id",
        "intervention_id",
    ]) {
        assert.ok(key in t, `trace key ${key} present`);
    }
    assert.equal(t.trace_id, outcome.traceId);
    assert.ok(Array.isArray(t.facts) && t.facts.length > 0);
    assert.ok(Array.isArray(t.evidence) && t.evidence.length > 0);
    assert.equal(t.reasoning_provider, "fake-reasoning");
    assert.ok(t.recommendation_id, "recommendation id recorded in trace");
});
test("Gate J: malformed health input is rejected, not silently accepted", async () => {
    const runtime = await createTestRuntime({ seedPatients: [] });
    await assert.rejects(runtime.healthData.recordFact({
        subjectId: "syn-001",
        fact: {
            kind: "Observation",
            subjectId: "syn-001",
            id: "",
            createdAt: "",
            updatedAt: "",
            status: "bogus-status",
            provenance: [],
            version: 1,
            code: { code: "x" },
            value: { kind: "quantity", value: 1, unit: "kg" },
            source: { type: "user" },
        },
    }), (e) => e instanceof HealthOSError && e.code === "VALIDATION_ERROR");
    await assert.rejects(runtime.healthData.recordFact({
        subjectId: "syn-001",
        fact: {
            kind: "Observation",
            subjectId: "other-subject",
            id: "",
            createdAt: "",
            updatedAt: "",
            status: "final",
            provenance: [],
            version: 1,
            code: { code: "x" },
            value: { kind: "quantity", value: 1, unit: "kg" },
            source: { type: "user" },
        },
    }), (e) => e instanceof HealthOSError && e.code === "VALIDATION_ERROR");
});
//# sourceMappingURL=gate-a-e2e.test.js.map