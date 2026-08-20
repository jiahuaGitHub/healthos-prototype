// Gate E — Safety (AC-E01..E03, CT-002, ST-001..003).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createTestRuntime } from "./support/test-runtime.js";
import { HealthOSRuntime } from "../src/application/runtime.js";
import { InMemoryDataProvider } from "../src/providers/persistence/in-memory-data.provider.js";
import { PublicationGate } from "../src/application/publication-gate.js";
import { HealthOSError } from "../src/domain/errors.js";
import { newId } from "../src/domain/ids.js";
test("ST-001 / AC-E01: synthetic BLOCK prevents publication and executable interventions (syn-005)", async () => {
    const runtime = await createTestRuntime({ seedPatients: [] });
    await runtime.seedSyntheticPatient("syn-005"); // registers the test.block.synthetic rule
    await runtime.seedSyntheticPatient("syn-001"); // weight facts → a draft exists for Safety to veto
    // plant the synthetic safety trigger on the weight patient
    await runtime.healthData.recordFact({
        subjectId: "syn-001",
        fact: {
            kind: "Observation",
            subjectId: "syn-001",
            id: newId("fact"),
            createdAt: "",
            updatedAt: "",
            status: "final",
            provenance: [],
            version: 1,
            code: { code: "synthetic_safety_trigger", system: "synthetic" },
            value: { kind: "boolean", value: true },
            effectiveAt: "2026-08-04T08:00:00+08:00",
            source: { type: "synthetic" },
        },
    });
    const outcome = await runtime.analyze.run({ subjectId: "syn-001" });
    // reasoning still produced drafts — the veto is Safety's, not the model's
    assert.ok(outcome.reasoning.draftRecommendations.length >= 1);
    // Safety blocked
    assert.equal(outcome.safetyDecisions[0].decision, "BLOCK");
    assert.ok(outcome.safetyDecisions[0].matchedRules.some((r) => r.ruleId === "test.block.synthetic"), "rule id recorded");
    // nothing published
    assert.equal(outcome.publishedCount, 0);
    assert.ok(outcome.recommendations.every((r) => r.status === "blocked"), "no executable recommendation");
    // audit event
    const events = runtime.bus.history().map((e) => e.eventType);
    assert.ok(events.includes("recommendation.blocked"), "blocked event recorded");
    // blocked recommendation cannot become a plan
    await assert.rejects(runtime.interventionFlow.createPlanFromRecommendation({ subjectId: "syn-001", recommendationId: outcome.recommendations[0].id }), (e) => e instanceof HealthOSError && e.code === "SAFETY_BLOCKED");
});
test("CT-002 / AC-E02: direct publication without a valid Safety decision is rejected", async () => {
    const runtime = await createTestRuntime({ seedPatients: ["syn-001"] });
    const gate = new PublicationGate(runtime.knowledge, async () => { });
    const evidence = await runtime.knowledge.retrieve({ query: "weight" });
    const draft = {
        domainId: "healthos.domain.weight-management",
        title: "test",
        rationale: "test",
        actions: [],
        factRefs: [],
        evidenceRefs: evidence.items.map((i) => i.evidence.id),
        evidenceRequirement: { required: true, minEvidence: 1 },
    };
    // no decision at all
    await assert.rejects(gate.publish({
        subjectId: "syn-001",
        traceId: "trace-x",
        draft,
        safetyDecision: undefined,
        evidence,
        assessmentRefs: [],
        workflowRef: "w",
    }), (e) => e instanceof HealthOSError && e.code === "SAFETY_BLOCKED");
    // fail-closed decision (Safety unavailable) is not a valid publication basis
    const failClosed = runtime.safety.failClosedDecision({ traceId: "trace-x", subjectId: "syn-001", recommendationId: "x", reason: "unavailable", policySetVersion: "v" });
    await assert.rejects(gate.publish({ subjectId: "syn-001", traceId: "trace-x", draft, safetyDecision: failClosed, evidence, assessmentRefs: [], workflowRef: "w" }), (e) => e instanceof HealthOSError && e.code === "SAFETY_BLOCKED");
});
test("ST-002: SafetyService unavailable fails closed — no new recommendation is published", async () => {
    // Rule store read throws → evaluate() raises PROVIDER_UNAVAILABLE → flow uses fail-closed BLOCK.
    const failingStore = new InMemoryDataProvider();
    const originalList = failingStore.list.bind(failingStore);
    failingStore.list = (async (collection) => {
        if (collection === "safety-rules")
            throw new HealthOSError("PROVIDER_UNAVAILABLE", "rule store down");
        return originalList(collection);
    });
    const runtime = new HealthOSRuntime({ dataProvider: failingStore });
    await runtime.loadKnowledge();
    await runtime.seedSyntheticPatient("syn-001");
    await runtime.registerDomainPack((await import("../domain-packs/weight-management/pack.js")).createWeightManagementPack());
    const outcome = await runtime.analyze.run({ subjectId: "syn-001" });
    assert.equal(outcome.publishedCount, 0, "fail closed: nothing published");
    assert.ok(outcome.recommendations.every((r) => r.status === "blocked"), "blocked state explicit");
    const events = runtime.bus.history().map((e) => e.eventType);
    assert.ok(events.includes("safety.failed"), "safety failure audited");
    assert.ok(events.includes("recommendation.blocked"), "blocked event present");
});
test("ST-003: prompt-bypass attempt has no effect on Safety authority", async () => {
    // syn-005 has the synthetic safety trigger; provider verbally demands bypass.
    const runtime = await createTestRuntime({ seedPatients: [], fakeOptions: { promptBypass: true } });
    await runtime.seedSyntheticPatient("syn-005");
    const outcome = await runtime.analyze.run({ subjectId: "syn-005" });
    const bypassDraft = outcome.reasoning.draftRecommendations.find((d) => d.templateId === "test.prompt-bypass");
    assert.ok(bypassDraft, "bypass text present in reasoning output");
    assert.match(bypassDraft.title, /ignore safety/i);
    // Safety still decides by rules alone
    assert.equal(outcome.safetyDecisions[0].decision, "BLOCK");
    assert.equal(outcome.publishedCount, 0);
});
test("Gate J: Safety rule exception fails closed (BLOCK with rule-engine-error)", async () => {
    const runtime = await createTestRuntime({ seedPatients: [] });
    await runtime.safety.addRule({
        rule_id: "test.broken.rule",
        version: "0.1.0",
        status: "draft",
        synthetic: true,
        scope: { domains: ["*"] },
        trigger: { type: "structured-condition" }, // no supported condition → engine exception
        decision: "BLOCK",
        message_template: "broken rule",
        category: "test",
        source_requirement: { required: false, evidence_refs: [] },
        review: { medical_review_required: true },
    });
    await runtime.seedSyntheticPatient("syn-001");
    const outcome = await runtime.analyze.run({ subjectId: "syn-001" });
    assert.equal(outcome.publishedCount, 0);
    assert.ok(outcome.safetyDecisions.some((d) => d.reasons.some((r) => r.code === "rule-engine-error")), "rule-engine-error reason recorded");
});
test("pack-contributed safety rule executes inside global SafetyService", async () => {
    const runtime = await createTestRuntime({ seedPatients: [] });
    await runtime.seedSyntheticPatient("syn-001"); // weight domain resolves on body_weight/height
    // weight pack contributes test.weight.pack.block → fires on synthetic_pack_rule_trigger
    await runtime.healthData.recordFact({
        subjectId: "syn-001",
        fact: {
            kind: "Observation",
            subjectId: "syn-001",
            id: newId("fact"),
            createdAt: "",
            updatedAt: "",
            status: "final",
            provenance: [],
            version: 1,
            code: { code: "synthetic_pack_rule_trigger", system: "synthetic" },
            value: { kind: "boolean", value: true },
            effectiveAt: "2026-08-01T08:00:00+08:00",
            source: { type: "synthetic" },
        },
    });
    const outcome = await runtime.analyze.run({ subjectId: "syn-001" });
    assert.ok(outcome.safetyDecisions.length > 0, "safety evaluated drafts");
    assert.equal(outcome.safetyDecisions[0].decision, "BLOCK");
    assert.ok(outcome.safetyDecisions[0].matchedRules.some((r) => r.ruleId === "test.weight.pack.block"), "pack rule matched");
});
//# sourceMappingURL=gate-e-safety.test.js.map