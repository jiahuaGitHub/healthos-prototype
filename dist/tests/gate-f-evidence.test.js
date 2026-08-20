// Gate F — Evidence & Provenance (AC-F01..F03, CT-003, ET-001..002).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createTestRuntime } from "./support/test-runtime.js";
import { PublicationGate } from "../src/application/publication-gate.js";
import { HealthOSError } from "../src/domain/errors.js";
test("AC-F01: every Evidence has source identifier and version metadata", async () => {
    const runtime = await createTestRuntime({ seedPatients: [] });
    const evidence = await runtime.knowledge.retrieve({ query: "weight" });
    assert.ok(evidence.items.length > 0);
    for (const c of evidence.items) {
        assert.ok(c.evidence.sourceId, "source id present");
        const source = await runtime.knowledge.getSource(c.evidence.sourceId);
        assert.ok(source, "source record exists");
        assert.ok(source.version, "source version metadata present");
        assert.ok(c.evidence.extractedAt, "extraction time present");
    }
});
test("CT-003 / AC-F02: publication with a nonexistent Evidence ID is rejected", async () => {
    const runtime = await createTestRuntime({ seedPatients: [] });
    const gate = new PublicationGate(runtime.knowledge, async () => { });
    const evidence = await runtime.knowledge.retrieve({ query: "weight" });
    const draft = {
        domainId: "healthos.domain.weight-management",
        title: "fabricated evidence test",
        rationale: "test",
        actions: [],
        factRefs: [],
        evidenceRefs: ["ev.does.not.exist"],
        evidenceRequirement: { required: true, minEvidence: 1 },
    };
    // produce a real PASS decision:
    const realDecision = await runtime.safety.evaluate({
        traceId: "t",
        subjectId: "s",
        patientSnapshot: { subjectId: "s", facts: [], dataQuality: [], builtAt: new Date().toISOString() },
        recommendationDraft: draft,
        evidence,
        activeDomains: [],
        policySetVersion: "v",
    });
    assert.equal(realDecision.decision, "PASS");
    await assert.rejects(gate.publish({ subjectId: "s", traceId: "t", draft, safetyDecision: realDecision, evidence, assessmentRefs: [], workflowRef: "w" }), (e) => e instanceof HealthOSError && e.code === "EVIDENCE_INSUFFICIENT");
});
test("ET-001 / AC-E03: no matching evidence → evidence-insufficient state, no fabricated sources", async () => {
    const runtime = await createTestRuntime({ seedPatients: [] });
    // A pack whose knowledge query matches nothing.
    const noMatchPack = {
        manifest: {
            id: "healthos.domain.nomatch",
            version: "0.1.0",
            status: "experimental",
            display_name: "NoMatch",
            requires: { health_data: ">=0.1", medical_knowledge: ">=0.1", reasoning: ">=0.1", safety: ">=0.1", intervention: ">=0.1" },
            contributes: {
                terminology: false,
                metrics: true,
                knowledge_queries: true,
                rules: false,
                assessments: true,
                intervention_templates: true,
                workflows: false,
                ui_metadata: "none",
            },
        },
        metrics: () => [{ metric_id: "nomatch.m", reads: ["synthetic_metric_x"], display: "x", note: "synthetic" }],
        knowledgeQueries: () => [
            { query_id: "nomatch.q", topic: "zzzz-no-match-topic", keywords: ["zzzzzunique-token-q7"], minEvidence: 1, evidenceRequired: true },
        ],
        safetyRules: () => [],
        assessmentTemplates: () => [],
        interventionTemplates: () => [
            {
                template_id: "nomatch.t",
                name: "needs evidence",
                actions: [{ actionId: "a", kind: "synthetic", title: "a", description: "synthetic" }],
                goals: [],
                synthetic: true,
            },
        ],
        hooks: { selectQueries: () => ["nomatch.q"] },
        selfTests: () => [],
    };
    await runtime.registerDomainPack(noMatchPack);
    await runtime.healthData.recordFact({
        subjectId: "syn-006",
        fact: {
            kind: "Observation",
            subjectId: "syn-006",
            id: "fact-nomatch-1",
            createdAt: "",
            updatedAt: "",
            status: "final",
            provenance: [],
            version: 1,
            code: { code: "synthetic_metric_x", system: "synthetic" },
            value: { kind: "quantity", value: 1, unit: "synthetic" },
            effectiveAt: "2026-08-05T08:00:00+08:00",
            source: { type: "synthetic" },
        },
    });
    // direct retrieval: no match, explicit state
    const set = await runtime.knowledge.retrieve({ query: "intentionally-no-match", keywords: ["zzzzzunique-token-q7"] });
    assert.equal(set.items.length, 0, "no fabricated evidence");
    assert.equal(set.completeness, "partial", "evidence-insufficient state explicit");
    // full flow: evidence-required draft cannot publish
    const outcome = await runtime.analyze.run({ subjectId: "syn-006" });
    assert.equal(outcome.publishedCount, 0, "nothing published without evidence");
    assert.ok(outcome.evidence.items.length === 0, "no invented sources in evidence set");
});
test("ET-002 / AC-F03: historical recommendation keeps v1 evidence after source v2 registration", async () => {
    const runtime = await createTestRuntime({ seedPatients: ["syn-001"] });
    // register v1 + index
    await runtime.knowledge.registerSource({
        source: {
            id: "syn.versioned.source",
            title: "Versioned Synthetic Source",
            sourceType: "other",
            version: "1.0.0",
            status: "active",
            verified: false,
        },
    });
    await runtime.knowledge.indexSource({
        sourceId: "syn.versioned.source",
        evidenceUnits: [
            {
                evidence_id: "ev.versioned.v1",
                claim_summary: "version one claim",
                extraction_method: "manual",
                verified: false,
                synthetic: true,
            },
        ],
    });
    // publish a recommendation bound to v1 evidence through the real gate path
    const outcome = await runtime.analyze.run({ subjectId: "syn-001" });
    const rec = outcome.recommendations.find((r) => r.status.startsWith("published"));
    assert.ok(rec, "published recommendation");
    assert.ok(rec.evidenceRefs.length > 0);
    // register v2 + index (supersede)
    await runtime.knowledge.registerSource({
        source: {
            id: "syn.versioned.source",
            title: "Versioned Synthetic Source v2",
            sourceType: "other",
            version: "2.0.0",
            status: "active",
            verified: false,
        },
    });
    await runtime.knowledge.indexSource({
        sourceId: "syn.versioned.source",
        evidenceUnits: [
            { evidence_id: "ev.versioned.v2", claim_summary: "version two claim", extraction_method: "manual", verified: false, synthetic: true },
        ],
    });
    // historical recommendation still references the ORIGINAL evidence ids
    const stored = await runtime.store.get("recommendations", rec.id);
    assert.deepEqual(stored.evidenceRefs, rec.evidenceRefs, "historical refs unchanged");
    for (const ref of rec.evidenceRefs) {
        const ev = await runtime.knowledge.getEvidence(ref);
        assert.ok(ev, `original evidence ${ref} still resolvable`);
    }
});
//# sourceMappingURL=gate-f-evidence.test.js.map