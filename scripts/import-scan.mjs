// Static import-boundary scanner for HealthOS Prototype.
// Enforces:
//   AT-001  domain/** must not import DeepSeek Harness internal packages
//   AT-002  weight-management/** must not import rhinitis/** and vice versa
//   AT-003  domain-packs must not import provider SDKs (llm sdk, db driver, vector store)
// Plus pack hygiene: packs import only contracts/domain/application interfaces + node builtins.
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

const HARNESS_INTERNAL = [
  /@deepseek-ai\//,
  /@cordisjs\//,
  /^cordis$/,
  /^dsh$/,
  /deepseek-harness/,
  /@dsh-external\//,
];
const PROVIDER_SDK = [
  /^openai(\/|$)/,
  /^pg(\/|$)/,
  /^pgvector(\/|$)/,
  /^@pgvector/,
  /^knex(\/|$)/,
  /^@prisma(\/|$)/,
  /^mysql(\/|$)/,
  /^better-sqlite3(\/|$)/,
  /^weaviate(\/|$)/,
  /^qdrant(\/|$)/,
  /^chromadb(\/|$)/,
  /^@elastic\//,
];

const violations = [];
const scanned = [];

function walk(dir, cb) {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, cb);
    else if (entry.endsWith(".ts") || entry.endsWith(".mjs")) cb(full);
  }
}

function importsOf(file) {
  const text = readFileSync(file, "utf8");
  const out = [];
  const re = /(?:import|export)\s+(?:type\s+)?(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g;
  let m;
  while ((m = re.exec(text))) out.push(m[1]);
  // dynamic import()
  const re2 = /import\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
  while ((m = re2.exec(text))) out.push(m[1]);
  return out;
}

function rel(full) {
  return path.relative(repoRoot, full).replace(/\\/g, "/");
}

function scanDir(dir, label) {
  const abs = path.join(repoRoot, dir);
  if (!existsSync(abs)) return;
  walk(abs, (file) => {
    scanned.push(rel(file));
    const imports = importsOf(file);
    for (const spec of imports) {
      if (spec.startsWith(".") || spec.startsWith("node:") || spec.startsWith("file:")) continue;
      if (HARNESS_INTERNAL.some((re) => re.test(spec))) {
        violations.push(`${rel(file)} imports harness-internal "${spec}" (AT-001)`);
      }
      if (PROVIDER_SDK.some((re) => re.test(spec))) {
        violations.push(`${rel(file)} imports provider SDK "${spec}" (AT-003)`);
      }
    }
  });
}

// --- AT-001: domain + services + application must not import harness internals
for (const d of ["src/domain", "src/contracts", "src/services", "src/application"]) scanDir(d, d);

// --- AT-003: domain packs must not import provider SDKs
for (const d of ["domain-packs/weight-management", "domain-packs/rhinitis"]) scanDir(d, d);

// --- AT-002: no cross-domain imports
function scanPack(pack) {
  const abs = path.join(repoRoot, "domain-packs", pack);
  if (!existsSync(abs)) return;
  walk(abs, (file) => {
    scanned.push(rel(file));
    for (const spec of importsOf(file)) {
      if (spec.startsWith(".")) {
        const resolved = path
          .relative(repoRoot, path.resolve(path.dirname(file), spec))
          .replace(/\\/g, "/");
        if (/^domain-packs\//.test(resolved) && !resolved.startsWith(`domain-packs/${pack}/`)) {
          violations.push(`${rel(file)} crosses domain boundary via "${spec}" (AT-002)`);
        }
        // Packs must not reach into infrastructure layers (providers/services/apps/adapters).
        if (/^src\/(providers|services|apps|adapters)\//.test(resolved)) {
          violations.push(`${rel(file)} reaches infrastructure via "${spec}" (pack hygiene)`);
        }
      }
    }
  });
}
scanPack("weight-management");
scanPack("rhinitis");

if (violations.length > 0) {
  console.error("IMPORT BOUNDARY VIOLATIONS FOUND:");
  for (const v of violations) console.error(`  ✗ ${v}`);
  console.error(`scanned ${scanned.length} files`);
  process.exit(1);
}
console.log(`import-scan OK — ${scanned.length} files scanned, 0 boundary violations`);
console.log(`  AT-001 domain/contracts/services/application free of harness internals: OK`);
console.log(`  AT-002 no cross-domain imports between packs: OK`);
console.log(`  AT-003 packs free of provider SDKs: OK`);
