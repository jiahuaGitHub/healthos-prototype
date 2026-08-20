// Gate B — Domain Extensibility (AC-B01..B03) + Domain Lifecycle (DL-001..003).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createTestRuntime, repoRoot } from "./support/test-runtime.js";
import { HealthOSRuntime } from "../src/application/runtime.js";
import { InMemoryDataProvider } from "../src/providers/persistence/in-memory-data.provider.js";
import { HealthOSError } from "../src/domain/errors.js";
test("IT-002 / AC-B01: Rhinitis resolves and runs using shared capabilities, no Core changes", async () => {
    // Rhinitis-only runtime (weight pack not required — AC-B02)
    const runtime = await createTestRuntime({ withWeightPack: false, seedPatients: [] });
    await runtime.seedSyntheticPatient("syn-002");
    const domains = await runtime.registry.list();
    assert.deepEqual(domains.map((d) => d.manifest.id).sort(), ["healthos.domain.rhinitis"]);
    const outcome = await runtime.analyze.run({ subjectId: "syn-002" });
    assert.ok(outcome.domains.includes("healthos.domain.rhinitis"), "rhinitis domain resolved for symptom facts");
    assert.ok(outcome.recommendations.some((r) => r.status.startsWith("published")), "rhinitis recommendation published");
    const rh = outcome.recommendations.find((r) => r.domainId === "healthos.domain.rhinitis");
    assert.ok(rh, "recommendation carries rhinitis domainId");
    // shared services reused: reasoning provider is the same seam
    assert.equal(outcome.reasoning.provider.provider, "fake-reasoning");
});
test("DL-001: pack load validates manifest, resolves dependencies, runs self-tests, marks ACTIVE", async () => {
    const runtime = await createTestRuntime({ seedPatients: [] });
    const descriptor = await runtime.registry.get("healthos.domain.weight-management");
    assert.ok(descriptor, "weight pack registered");
    assert.equal(descriptor.lifecycle, "ACTIVE");
    assert.ok(descriptor.activatedAt, "activation time recorded");
});
test("DL-002: unloading WeightManagementPack keeps Rhinitis and historical data intact", async () => {
    const runtime = await createTestRuntime({ seedPatients: ["syn-001", "syn-002"] });
    await runtime.analyze.run({ subjectId: "syn-001" }); // produces historical records
    await runtime.registry.unregister("healthos.domain.weight-management");
    const weight = await runtime.registry.get("healthos.domain.weight-management");
    assert.equal(weight.lifecycle, "UNLOADED");
    // historical data preserved (facts, recommendations)
    const facts = await runtime.healthData.queryFacts({ subjectId: "syn-001" });
    assert.ok(facts.total > 0, "historical facts remain after unload");
    const recs = await runtime.store.list("recommendations");
    assert.ok(recs.length > 0, "historical recommendations remain after unload");
    // Rhinitis still works
    const outcome = await runtime.analyze.run({ subjectId: "syn-002" });
    assert.ok(outcome.domains.includes("healthos.domain.rhinitis"), "rhinitis continues after weight unload");
});
test("DL-003: invalid pack (unknown required capability) refuses activation with explicit error", async () => {
    const runtime = new HealthOSRuntime({ dataProvider: new InMemoryDataProvider() });
    const bogus = {
        manifest: {
            id: "healthos.domain.bogus",
            version: "0.1.0",
            status: "experimental",
            display_name: "Bogus",
            requires: { unknown_capability: ">=0.1", health_data: ">=0.1" },
            contributes: {
                terminology: false,
                metrics: false,
                knowledge_queries: false,
                rules: false,
                assessments: false,
                intervention_templates: false,
                workflows: false,
                ui_metadata: "none",
            },
        },
        metrics: () => [],
        knowledgeQueries: () => [],
        safetyRules: () => [],
        assessmentTemplates: () => [],
        interventionTemplates: () => [],
        hooks: {},
        selfTests: () => [],
    };
    await assert.rejects(runtime.registerDomainPack(bogus), (e) => e instanceof HealthOSError && e.code === "DOMAIN_NOT_AVAILABLE");
    const descriptor = await runtime.registry.get("healthos.domain.bogus");
    assert.equal(descriptor.lifecycle, "FAILED");
    assert.ok(descriptor.failure, "failure reason recorded");
});
test("Gate J: Domain Pack startup failure is explicit", async () => {
    const runtime = new HealthOSRuntime({ dataProvider: new InMemoryDataProvider() });
    const failing = {
        manifest: {
            id: "healthos.domain.failing",
            version: "0.1.0",
            status: "experimental",
            display_name: "Failing",
            requires: { health_data: ">=0.1" },
            contributes: {
                terminology: false,
                metrics: false,
                knowledge_queries: false,
                rules: false,
                assessments: false,
                intervention_templates: false,
                workflows: false,
                ui_metadata: "none",
            },
        },
        metrics: () => [],
        knowledgeQueries: () => [],
        safetyRules: () => [],
        assessmentTemplates: () => [],
        interventionTemplates: () => [],
        hooks: {},
        selfTests: () => [{ id: "boom", run: () => { throw new Error("self-test exploded"); } }],
    };
    await assert.rejects(runtime.registerDomainPack(failing), (e) => e instanceof HealthOSError && e.code === "DOMAIN_NOT_AVAILABLE");
    const descriptor = await runtime.registry.get("healthos.domain.failing");
    assert.equal(descriptor.lifecycle, "FAILED");
    assert.match(descriptor.failure ?? "", /self-test/);
});
test("AC-B03: no cross-domain imports (static check on pack source)", async () => {
    const { readFileSync } = await import("node:fs");
    const root = repoRoot();
    const weight = readFileSync(`${root}/domain-packs/weight-management/pack.ts`, "utf8");
    const rhinitis = readFileSync(`${root}/domain-packs/rhinitis/pack.ts`, "utf8");
    assert.ok(!weight.includes("rhinitis/pack"), "weight pack does not import rhinitis");
    assert.ok(!rhinitis.includes("weight-management/pack"), "rhinitis pack does not import weight-management");
    assert.ok(!weight.includes(`../rhinitis/`), "no relative import into rhinitis");
    assert.ok(!rhinitis.includes(`../weight-management/`), "no relative import into weight-management");
});
test("AT-004 / AC-B01: adding Rhinitis changed zero Core files (change budget)", async () => {
    // Snapshot was recorded immediately after the Weight baseline commit (see docs/reports/rhinitis-change-surface.md).
    const { readFileSync, readdirSync, statSync, existsSync } = await import("node:fs");
    const path = await import("node:path");
    const root = repoRoot();
    const snapshotFile = `${root}/docs/reports/core-file-snapshot.json`;
    const snapshot = JSON.parse(readFileSync(snapshotFile, "utf8"));
    const hash = (text) => {
        let h = 5381;
        for (let i = 0; i < text.length; i++)
            h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
        return h.toString(16).padStart(8, "0");
    };
    const coreDirs = ["src/contracts", "src/domain", "src/services", "src/application", "src/providers", "src/adapters"];
    const current = {};
    const walk = (d) => {
        for (const entry of readdirSync(d)) {
            const full = path.join(d, entry);
            if (statSync(full).isDirectory())
                walk(full);
            else if (entry.endsWith(".ts")) {
                current[path.relative(root, full).replace(/\\/g, "/")] = hash(readFileSync(full, "utf8"));
            }
        }
    };
    for (const d of coreDirs) {
        const abs = path.join(root, d);
        if (existsSync(abs) && statSync(abs).isDirectory())
            walk(abs);
    }
    assert.deepEqual(current, snapshot, "core files unchanged since weight baseline (Rhinitis required no Core changes)");
});
//# sourceMappingURL=gate-b-extensibility.test.js.map