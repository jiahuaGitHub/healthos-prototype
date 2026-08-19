// Zero-dependency command dispatcher for HealthOS Prototype.
// Usage: node scripts/run.mjs <command> [args...]
// Commands: install | build | typecheck | test [architecture|safety|integration|failure] |
//           import-scan | snapshot-core | seed | dev
import { spawnSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, writeFileSync, readFileSync, statSync, copyFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findTsc, findTypeRoots } from "./find-tsc.mjs";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const tsc = findTsc();
const typeRoots = findTypeRoots();

function log(msg) {
  console.log(`[run] ${msg}`);
}

function ensureLocalTsconfigs() {
  if (!typeRoots) {
    // No external @types/node: fall back to repo-local node_modules if a future install provides it.
    return { check: "tsconfig.json", build: "tsconfig.build.json" };
  }
  const base = {
    extends: "./tsconfig.json",
    compilerOptions: { typeRoots: [typeRoots], types: ["node"] },
  };
  const local = path.join(repoRoot, "tsconfig.local.json");
  writeFileSync(local, JSON.stringify(base, null, 2) + "\n");
  const localBuild = path.join(repoRoot, "tsconfig.local.build.json");
  writeFileSync(
    localBuild,
    JSON.stringify({ extends: "./tsconfig.local.json", compilerOptions: { noEmit: false } }, null, 2) + "\n"
  );
  return { check: local, build: localBuild };
}

function runNode(args, opts = {}) {
  const res = spawnSync(process.execPath, args, { stdio: "inherit", cwd: repoRoot, ...opts });
  if (res.error) throw res.error;
  process.exitCode = res.status ?? 1;
  return res.status ?? 1;
}

function listTestFiles(dir, filter) {
  const out = [];
  const walk = (d) => {
    for (const entry of readdirSync(d)) {
      const full = path.join(d, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (entry.endsWith(".test.js")) out.push(full);
    }
  };
  walk(dir);
  return out.filter((f) => (filter ? f.includes(`-${filter}-`) || f.includes(`/${filter}/`) : true));
}

const cmd = process.argv[2];
const args = process.argv.slice(3);

switch (cmd) {
  case "install": {
    // Zero runtime dependencies: nothing to fetch. pnpm/Vitest unavailable in this env (ADR-003).
    log("no dependencies to install (zero-dependency prototype; see ADR-003)");
    break;
  }
  case "build": {
    if (!tsc) throw new Error("TypeScript compiler not found (set HEALTHOS_TSC_PATH)");
    const cfg = ensureLocalTsconfigs().build;
    log(`compiling with ${tsc} (config ${cfg})`);
    const res = spawnSync(process.execPath, [tsc, "-p", cfg], { stdio: "inherit", cwd: repoRoot });
    if ((res.status ?? 1) !== 0) {
      process.exitCode = res.status ?? 1;
      break;
    }
    copyPackAssets();
    log("build complete (dist/ + domain-pack assets copied)");
    break;
  }
  case "typecheck": {
    if (!tsc) throw new Error("TypeScript compiler not found (set HEALTHOS_TSC_PATH)");
    const cfg = ensureLocalTsconfigs().check;
    log(`typechecking with ${tsc} (config ${cfg})`);
    const res = spawnSync(process.execPath, [tsc, "-p", cfg, "--noEmit"], { stdio: "inherit", cwd: repoRoot });
    process.exitCode = res.status ?? 1;
    break;
  }
  case "test": {
    if (!existsSync(path.join(repoRoot, "dist", "tests"))) {
      log("dist missing — running build first");
      runNode([process.execPath, path.join(repoRoot, "scripts", "run.mjs"), "build"]);
      if (process.exitCode) process.exit(process.exitCode);
    }
    const filter = args[0] || null;
    const files = listTestFiles(path.join(repoRoot, "dist", "tests"), filter);
    if (files.length === 0) {
      log(`no test files matched filter "${filter}"`);
      process.exitCode = 1;
      break;
    }
    log(`running ${files.length} keyless test file(s) via node:test (in-process, no child pipes)`);
    // Each test file runs in its own `node <file>` process (node:test executes tests
    // in-process on direct execution). This avoids node --test's piped child processes,
    // which the sandbox denies (EPERM on pipes).
    let failed = 0;
    for (const file of files) {
      const res = spawnSync(process.execPath, [file], { stdio: "inherit", cwd: repoRoot });
      if (res.status !== 0) failed += 1;
    }
    log(failed === 0 ? `ALL ${files.length} test file(s) PASSED` : `${failed} of ${files.length} test file(s) FAILED`);
    process.exitCode = failed === 0 ? 0 : 1;
    break;
  }
  case "import-scan": {
    const res = spawnSync(process.execPath, [path.join(repoRoot, "scripts", "import-scan.mjs")], {
      stdio: "inherit",
      cwd: repoRoot,
    });
    process.exitCode = res.status ?? 1;
    break;
  }
  case "snapshot-core": {
    const coreDirs = ["src/contracts", "src/domain", "src/services", "src/application", "src/providers", "src/adapters"];
    const snapshot = {};
    const walk = (d) => {
      for (const entry of readdirSync(d)) {
        const full = path.join(d, entry);
        if (statSync(full).isDirectory()) walk(full);
        else if (entry.endsWith(".ts")) {
          snapshot[path.relative(repoRoot, full).replace(/\\/g, "/")] = hash(readFileSync(full, "utf8"));
        }
      }
    };
    coreDirs.forEach((d) => {
      const abs = path.join(repoRoot, d);
      if (existsSync(abs)) walk(abs);
    });
    const out = path.join(repoRoot, "docs", "reports", "core-file-snapshot.json");
    mkdirSync(path.dirname(out), { recursive: true });
    writeFileSync(out, JSON.stringify(snapshot, null, 2) + "\n");
    log(`core snapshot written: ${out} (${Object.keys(snapshot).length} files)`);
    break;
  }
  case "seed": {
    const res = spawnSync(process.execPath, [path.join(repoRoot, "dist", "src", "apps", "seed.js")], {
      stdio: "inherit",
      cwd: repoRoot,
    });
    process.exitCode = res.status ?? 1;
    break;
  }
  case "dev": {
    if (!existsSync(path.join(repoRoot, "dist"))) {
      runNode([process.execPath, path.join(repoRoot, "scripts", "run.mjs"), "build"]);
    }
    const server = spawn(process.execPath, [path.join(repoRoot, "dist", "src", "apps", "api", "server.js")], {
      stdio: "inherit",
      cwd: repoRoot,
    });
    server.on("exit", (code) => {
      process.exitCode = code ?? 0;
    });
    break;
  }
  default:
    console.error(`unknown command: ${cmd}`);
    console.error("usage: node scripts/run.mjs install|build|typecheck|test [filter]|import-scan|snapshot-core|seed|dev");
    process.exitCode = 1;
}

function hash(text) {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
  return h.toString(16).padStart(8, "0");
}

function copyPackAssets() {
  // Packs read their manifests/rules relative to the module dir at runtime, so non-TS
  // assets must be copied into dist/domain-packs/.
  const packsSrc = path.join(repoRoot, "domain-packs");
  const packsDest = path.join(repoRoot, "dist", "domain-packs");
  const copyDir = (src, dest) => {
    for (const entry of readdirSync(src)) {
      const full = path.join(src, entry);
      if (statSync(full).isDirectory()) {
        copyDir(full, path.join(dest, entry));
      } else if (/\.(yaml|yml|json|md)$/.test(entry)) {
        mkdirSync(dest, { recursive: true });
        copyFileSync(full, path.join(dest, entry));
      }
    }
  };
  copyDir(packsSrc, packsDest);
}
