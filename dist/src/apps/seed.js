// Seed command: build runtime, load knowledge, register packs, seed synthetic patients.
import { createBootstrap } from "./bootstrap.js";
const runtime = await createBootstrap({ dataDir: process.env.HEALTHOS_DATA_DIR });
const patients = (await runtime.healthData.queryFacts({ subjectId: "syn-001", limit: 1 })).total;
console.log(`seeded runtime: knowledge=${await runtime.knowledge.evidenceCount()} evidence units, ${patients}+ facts, domains=[${(await runtime.registry.list()).map((d) => d.manifest.id).join(", ")}]`);
//# sourceMappingURL=seed.js.map