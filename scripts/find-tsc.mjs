// Locate an offline TypeScript compiler. HealthOS Prototype has zero runtime deps;
// in this environment npm registry is unreachable, so the compiler is reused read-only
// from a known location (see HARNESS-BASELINE.md / docs/adr/adr-001.md).
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const KNOWN_TSC = [
  // environment override
  process.env.HEALTHOS_TSC_PATH,
  // sibling dev-checkout layouts (read-only reuse)
  "D:/Hermes_Work/company-mission-control/frontend/node_modules/typescript/lib/tsc.js",
  "D:/Hermes_Work/deepseek-harness-runtime/node_modules/typescript/lib/tsc.js",
  // relative to this repo (future pnpm install)
  path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "node_modules", "typescript", "lib", "tsc.js"),
  path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "node_modules", "typescript", "bin", "tsc"),
].filter(Boolean);

export function findTsc() {
  for (const candidate of KNOWN_TSC) {
    if (candidate && existsSync(candidate)) return candidate;
  }
  return null;
}

export function findTypeRoots() {
  // Directory that CONTAINS a `node` type package.
  const candidates = [
    process.env.HEALTHOS_TYPE_ROOTS,
    "D:/Hermes_Work/deepseek-harness-runtime/node_modules/@types",
    "D:/Hermes_Work/dsh-hiring-eval/node_modules/@types",
    "D:/Hermes_Work/claude-team/scripts/feishu_channel/node_modules/@types",
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (candidate && existsSync(path.join(candidate, "node", "package.json"))) return candidate;
  }
  return null;
}
