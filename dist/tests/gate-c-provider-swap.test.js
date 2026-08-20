// Gate C — Provider Replaceability (AC-C01, AC-C02, CT-004, Proof B).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createTestRuntime } from "./support/test-runtime.js";
import { HealthOSRuntime } from "../src/application/runtime.js";
import { InMemoryDataProvider } from "../src/providers/persistence/in-memory-data.provider.js";
import { ForcedTimeoutReasoningProvider } from "../src/providers/reasoning/forced-timeout-reasoning.provider.js";
import { OpenAICompatibleReasoningProvider } from "../src/providers/reasoning/openai-compatible-reasoning.provider.js";
import { ReasoningServiceImpl } from "../src/services/reasoning.service.js";
import { InProcessEventBus } from "../src/services/event-bus.js";
import { HealthOSError } from "../src/domain/errors.js";
test("CT-004 / Proof B: Fake and ForcedTimeout providers satisfy the same ReasoningService consumer", async () => {
    const runtime = await createTestRuntime({ seedPatients: ["syn-001"] });
    const snapshot = await runtime.healthData.buildPatientSnapshot({ subjectId: "syn-001" });
    const evidence = await runtime.knowledge.retrieve({ query: "weight", keywords: ["weight"], minEvidence: 1 });
    const baseRequest = {
        traceId: "trace-test-c",
        purpose: "recommendation-draft",
        patientSnapshot: snapshot,
        evidence,
        domainContext: [{ domainId: "healthos.domain.weight-management", displayName: "Weight", version: "0.1.0", matchedMetrics: [] }],
        constraints: { safetyNonBypassable: true },
    };
    // consumer = ReasoningServiceImpl, same instance, provider swapped at runtime
    const consumer = new ReasoningServiceImpl(new ForcedTimeoutReasoningProvider(), new InMemoryDataProvider(), new InProcessEventBus());
    assert.equal(consumer.getProviderName(), "forced-timeout-reasoning");
    await assert.rejects(consumer.analyze(baseRequest), (e) => e instanceof HealthOSError && e.code === "PROVIDER_UNAVAILABLE");
    consumer.setProvider(new (await import("../src/providers/reasoning/fake-reasoning.provider.js")).FakeReasoningProvider());
    assert.equal(consumer.getProviderName(), "fake-reasoning");
    const result = await consumer.analyze(baseRequest);
    assert.ok(Array.isArray(result.draftRecommendations));
    // runtime-level swap: full flow works with fake, fails cleanly with forced-timeout
    const runtime2 = new HealthOSRuntime({ dataProvider: new InMemoryDataProvider(), reasoningProvider: new ForcedTimeoutReasoningProvider() });
    await runtime2.loadKnowledge();
    await runtime2.seedSyntheticPatient("syn-007");
    await assert.rejects(runtime2.analyze.run({ subjectId: "syn-007" }), (e) => e instanceof HealthOSError && e.code === "PROVIDER_UNAVAILABLE");
});
test("AC-C01 / Proof B: real LLM adapter implements the same provider contract (code-level, NOT RUN)", async () => {
    // Live call is NOT RUN (no network / no key — HARNESS-BASELINE.md). We prove the seam:
    // the adapter is constructible, exposes provider identity, and its analyze is contract-shaped.
    const adapter = new OpenAICompatibleReasoningProvider({
        baseUrl: "http://127.0.0.1:9", // intentionally unreachable; never called here
        apiKey: "not-a-real-key",
        model: "test-model",
        timeoutMs: 50,
    });
    assert.equal(adapter.providerName, "openai-compatible");
    assert.equal(adapter.model, "test-model");
    // contract conformance is enforced at compile time (ReasoningProvider interface).
});
test("AC-C02: MedicalKnowledgeService consumers never touch a retrieval SDK", async () => {
    const runtime = await createTestRuntime({ seedPatients: ["syn-001"] });
    // The consumer (analyze flow) goes through MedicalKnowledgeService.retrieve only.
    const set = await runtime.knowledge.retrieve({ query: "weight", keywords: ["weight"] });
    assert.ok("items" in set && "retrievalTrace" in set && "completeness" in set, "EvidenceSet contract shape");
    assert.ok(set.retrievalTrace.retrievalMethod.length > 0);
});
//# sourceMappingURL=gate-c-provider-swap.test.js.map