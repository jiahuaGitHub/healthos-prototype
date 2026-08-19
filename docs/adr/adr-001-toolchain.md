# ADR-001 — Zero-dependency TypeScript toolchain (offline)

- **Status**: accepted (Round 1)
- **Date**: 2026-08-19

## Context

The execution environment has **no network** (npm registry unreachable: DNS resolves
registry.npmjs.org to 198.18.0.13, connections closed), **no pnpm**, **no Vitest**, and no
pre-installed TypeScript in the workspace. Node `v20.19.0` is available, as is a read-only
TypeScript `5.6.3` at `D:\Hermes_Work\company-mission-control\frontend\node_modules\typescript`
and `@types/node@26.2.0` at `D:\Hermes_Work\deepseek-harness-runtime\node_modules\@types`.

## Decision

- Source is TypeScript (strict), compiled by the offline tsc via `scripts/find-tsc.mjs`
  (env `HEALTHOS_TSC_PATH` / `HEALTHOS_TYPE_ROOTS` override). The compiler is reused
  read-only — never vendored into the repo.
- **Zero runtime dependencies** (Node stdlib only) so `install` is a no-op and everything
  runs offline.
- Tests use the **Node built-in test runner** (`node:test`) executed in-process per file
  (see ADR-002).
- Repo-local `tsconfig.local.json` / `tsconfig.local.build.json` are generated at build time
  to inject the external `typeRoots`; both are gitignored.

## Consequences

- `pnpm build`, `pnpm typecheck`, `pnpm test` work in a future networked environment with no
  code changes (package.json scripts call the same `scripts/run.mjs`).
- Postgres/pgvector/real LLM integration remain seams (ADR-005) — not blocked by toolchain.

---

# ADR-002 — node:test instead of Vitest

## Context

Vitest is unavailable and cannot be downloaded. The sandbox also blocks piped-stdio child
processes (`node --test` spawns test children with pipes → EPERM).

## Decision

- Tests are TypeScript compiled to `dist/tests/`, then each file is executed directly
  (`node dist/tests/<file>.test.js`). `node:test` runs the tests in-process and reports TAP;
  exit codes are aggregated by `scripts/run.mjs`.
- This satisfies AC-G03 (core tests without Harness) with zero additional tooling.

## Consequences

- Test isolation is per-file (fresh `HealthOSRuntime` per test; no cross-file state).
- A future switch to Vitest only requires replacing the `test` command in `scripts/run.mjs`.

---

# ADR-003 — pnpm unavailable; command dispatcher

## Context

pnpm is not installed; `corepack pnpm` is blocked (`EPERM mkdir` on the corepack cache dir)
and cannot download. The spec recommends pnpm (repository-pinned).

## Decision

- All commands are exposed via `node scripts/run.mjs <cmd>` and mirrored in `package.json`
  scripts for future pnpm use. `install` is documented as a no-op (zero deps).

---

# ADR-004 — Target Node ≥20 (prototype), not the Harness source requirement

## Context

The Harness source checkout requires Node `^22.19` / `>=24`. The environment has Node
`v20.19.0`, and Round 1 does **not** build DeepSeek Harness (Role B adapter is designed, not
activated).

## Decision

- HealthOS prototype targets ES2022 / Node ≥20. If a future round builds dsh from source,
  it must use a Node ≥22.19 environment or a dedicated runtime; this is a toolchain matter,
  not a HealthOS contract change.

---

# ADR-005 — Persistence & retrieval providers for Round 1

## Context

PostgreSQL + pgvector are the spec's preferred stores, but drivers cannot be installed offline.

## Decision

- `DataProvider` contract implemented by `InMemoryDataProvider` (tests) and
  `JsonFileDataProvider` (durable file persistence, atomic temp+rename). PostgreSQL is a
  future provider with an identical contract.
- `RetrievalProvider` implemented by `TermOverlapRetrievalProvider` (keyword scoring with
  stopword filtering). pgvector is a future provider behind the same seam. Retrieval score is
  **not** an evidence grade (11-MEDICAL-KNOWLEDGE-PACKAGING.md §7).
- Both are recorded NOT RUN in the acceptance matrix with explicit reasons.
