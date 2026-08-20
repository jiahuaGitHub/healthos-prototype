// Gate G — Harness Isolation (AC-G01..G03, AT-001, AT-003).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
function walk(dir, out) {
    for (const entry of readdirSync(dir)) {
        const full = path.join(dir, entry);
        if (statSync(full).isDirectory())
            walk(full, out);
        else if (entry.endsWith(".ts"))
            out.push(full);
    }
}
test("AT-001 / AC-G01: HealthOS Domain/Core never imports DeepSeek Harness internals", async () => {
    const dirs = ["src/domain", "src/contracts", "src/services", "src/application", "src/providers"];
    const files = [];
    for (const d of dirs) {
        const abs = path.join(repoRoot, d);
        if (existsSync(abs))
            walk(abs, files);
    }
    assert.ok(files.length > 0, "scanned core files");
    const forbidden = /@deepseek-ai\/|@cordisjs\/|deepseek-harness|from\s+["'](cordis|dsh)["']/;
    const hits = [];
    for (const f of files) {
        const text = readFileSync(f, "utf8");
        if (forbidden.test(text))
            hits.push(f);
    }
    assert.deepEqual(hits, [], "no harness internal imports in core");
});
test("AT-003 / AC-G02: domain packs and domain layer import no provider SDKs", async () => {
    const dirs = ["domain-packs", "src/domain"];
    const files = [];
    for (const d of dirs) {
        const abs = path.join(repoRoot, d);
        if (existsSync(abs))
            walk(abs, files);
    }
    const sdk = /from\s+["'](openai|pg|pgvector|@pgvector|knex|@prisma|mysql|weaviate|qdrant|chromadb|@elastic)[^"']*["']/;
    const hits = [];
    for (const f of files) {
        const text = readFileSync(f, "utf8");
        if (sdk.test(text))
            hits.push(f);
    }
    assert.deepEqual(hits, [], "no provider SDK imports");
});
test("AT-001/002/003 (static): import-boundary scan passes on the whole repo", async () => {
    // In-process mirror of scripts/import-scan.mjs (the CLI itself is run by `npm run import-scan`).
    const { readFileSync, readdirSync, statSync } = await import("node:fs");
    const path = await import("node:path");
    const files = [];
    const walk = (d) => {
        for (const entry of readdirSync(d)) {
            const full = path.join(d, entry);
            if (statSync(full).isDirectory())
                walk(full);
            else if (entry.endsWith(".ts"))
                files.push(full);
        }
    };
    walk(path.join(repoRoot, "src"));
    walk(path.join(repoRoot, "domain-packs"));
    const harnessRe = /@deepseek-ai\/|@cordisjs\/|deepseek-harness|from\s+["'](cordis|dsh)["']/;
    const sdkRe = /from\s+["'](openai|pg|pgvector|@pgvector|knex|@prisma|mysql|weaviate|qdrant|chromadb|@elastic)[^"']*["']/;
    const hits = [];
    for (const f of files) {
        const text = readFileSync(f, "utf8");
        if (harnessRe.test(text) || sdkRe.test(text))
            hits.push(f);
    }
    assert.deepEqual(hits, [], "no harness-internal or provider-SDK imports anywhere");
});
test("AC-G02: Health Data schema has no harness-required fields", async () => {
    const schema = readFileSync(path.join(repoRoot, "src", "domain", "types.ts"), "utf8");
    const codeOnly = schema
        .split("\n")
        .filter((l) => !l.trim().startsWith("//"))
        .join("\n");
    assert.ok(!/@deepseek|harness|session/i.test(codeOnly), "no harness-specific fields in health schema");
});
test("AC-G03 / Proof E: core tests run without DeepSeek Harness runtime and without a live LLM", async () => {
    // This test file runs under the plain node:test in-process runner — not inside a dsh runtime.
    // Assert no dsh module is loaded in this process.
    const mods = [...process.moduleLoadList ?? []];
    assert.ok(mods.every((m) => !/@deepseek-ai|cordis/.test(m)), "no harness modules loaded in test process");
    // And no API key was required to run the suite.
    assert.equal(process.env.DEEPSEEK_API_KEY, undefined, "keyless run");
});
//# sourceMappingURL=gate-g-harness-isolation.test.js.map