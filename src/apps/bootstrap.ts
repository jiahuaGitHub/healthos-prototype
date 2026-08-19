// Application bootstrap — composes the runtime, loads knowledge, registers the two
// Domain Packs and seeds synthetic patients. Used by the API server and seed command.
import { HealthOSRuntime } from "../application/runtime.js";
import { createWeightManagementPack } from "../../domain-packs/weight-management/pack.js";
import { createRhinitisPack } from "../../domain-packs/rhinitis/pack.js";

export interface BootstrapOptions {
  dataDir?: string;
}

export async function createBootstrap(options: BootstrapOptions = {}): Promise<HealthOSRuntime> {
  const runtime = new HealthOSRuntime({ dataDir: options.dataDir });
  await runtime.loadKnowledge();
  await runtime.registerDomainPack(createWeightManagementPack());
  await runtime.registerDomainPack(createRhinitisPack());
  await runtime.seedSyntheticPatient();
  return runtime;
}
