// Shared test support: builds a fresh offline HealthOS runtime per test.
import path from "node:path";
import { HealthOSRuntime } from "../../src/application/runtime.js";
import { InMemoryDataProvider } from "../../src/providers/persistence/in-memory-data.provider.js";
import { TermOverlapRetrievalProvider } from "../../src/providers/retrieval/term-overlap-retrieval.provider.js";
import { FakeReasoningProvider } from "../../src/providers/reasoning/fake-reasoning.provider.js";
import { createWeightManagementPack } from "../../domain-packs/weight-management/pack.js";
import { createRhinitisPack } from "../../domain-packs/rhinitis/pack.js";

export interface TestRuntimeOptions {
  withWeightPack?: boolean;
  withRhinitisPack?: boolean;
  seedPatients?: string[];
  fakeOptions?: { promptBypass?: boolean };
}

export async function createTestRuntime(options: TestRuntimeOptions = {}): Promise<HealthOSRuntime> {
  const store = new InMemoryDataProvider();
  const retrieval = new TermOverlapRetrievalProvider();
  const runtime = new HealthOSRuntime({
    dataProvider: store,
    retrievalProvider: retrieval,
    reasoningProvider: new FakeReasoningProvider(options.fakeOptions),
  });
  await runtime.loadKnowledge();
  if (options.withWeightPack !== false) await runtime.registerDomainPack(createWeightManagementPack());
  if (options.withRhinitisPack !== false) await runtime.registerDomainPack(createRhinitisPack());
  for (const id of options.seedPatients ?? ["syn-001"]) {
    await runtime.seedSyntheticPatient(id);
  }
  return runtime;
}

export async function seedOnly(runtime: HealthOSRuntime, patientId: string): Promise<void> {
  await runtime.seedSyntheticPatient(patientId);
}

/** Repo root as a plain filesystem path (decodes URL-encoded spaces, layout-aware). */
export function repoRoot(): string {
  const url = new URL("../../", import.meta.url);
  const decoded = decodeURIComponent(url.pathname).replace(/^\/([A-Za-z]:)/, "$1").replace(/\/+$/, "");
  // tests/support → ../../ lands on <root> in src, but <root>/dist in the compiled layout.
  if (decoded.replace(/\\/g, "/").endsWith("/dist")) return path.resolve(decoded, "..");
  return decoded;
}
