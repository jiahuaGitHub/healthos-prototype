# HealthOS Architecture Prototype 0.1

A working, ugly-but-complete architecture prototype that proves HealthOS can host multiple
health domains **without** turning the Core into disease-specific code, keep AI reasoning away
from raw health facts, and enforce an independent Safety veto before any recommendation is
published.

> ⚠️ **NOT medical software.** All patients, rules, evidence and recommendations in this repo
> are **synthetic architecture fixtures** (`synthetic`, `test.*`). Nothing here is clinical
> guidance. Real medical content is a documented resource gap (see `ARCHITECTURE-BLOCKERS.md`).

Spec source of truth: `HealthOS-Harness-Package-v0.1` (see `00-README.md` there). This repo is
the implementation.

## What is implemented (Round 1)

- **Six core services** per `06-SERVICE-CONTRACTS.md`: `HealthDataService`, `MedicalKnowledgeService`,
  `ReasoningService`, `SafetyService`, `InterventionService`, `DomainRegistry`.
- **Two Domain Packs** per `09-DOMAIN-PACK-SPEC.md`: `WeightManagementPack` and `RhinitisPack`
  (Rhinitis added with **zero Core changes** — Proof A).
- **Providers**: mandatory `FakeReasoningProvider` (offline), `ForcedTimeoutReasoningProvider`
  (failure fixture), `OpenAICompatibleReasoningProvider` (real-LLM adapter, live call NOT RUN),
  `InMemoryDataProvider` + `JsonFileDataProvider` (persistence), `TermOverlapRetrievalProvider`
  (retrieval seam), `LocalFileKnowledgeSourceProvider`.
- **Recommendation publication gate**: draft → evidence binding → Safety evaluation → publish/block.
  `BLOCK` is terminal and cannot be bypassed by reasoning output (Proof C).
- **Fact/Inference separation**: AI output is stored as `Assessment`, never as a Health Fact (Proof D).
- **Harness isolation**: zero `@deepseek-ai/*` imports; core tests run without DeepSeek Harness and
  without a live LLM (Proof E).
- **Minimal UI/API**: single-page UI + JSON API on `node:http` (no dependencies).

## Commands

Zero runtime dependencies; only Node.js (≥20) is required. `pnpm`/`npm install` is a no-op.

```text
node scripts/run.mjs install        # no-op (zero deps)
node scripts/run.mjs build          # compile TS → dist/ (uses offline TypeScript 5.6.3, see ADR-001)
node scripts/run.mjs typecheck      # strict typecheck (no emit)
node scripts/run.mjs test           # ALL keyless tests (node:test, in-process)
node scripts/run.mjs test architecture   # gate-g + gate-b files (import boundaries, extensibility)
node scripts/run.mjs test safety        # gate-e file (Safety)
node scripts/run.mjs test integration   # gate-a + gate-b files (e2e + domain)
node scripts/run.mjs import-scan   # static import-boundary scan (AT-001/002/003)
node scripts/run.mjs snapshot-core # record Core file hashes (AT-004 change budget)
node scripts/run.mjs seed          # bootstrap + seed synthetic patients
node scripts/run.mjs dev           # start minimal UI/API on http://127.0.0.1:4173
```

`package.json` mirrors these as `pnpm build`, `pnpm test`, etc. for a future networked environment.

## Keyless guarantee

`node scripts/run.mjs test` requires **no network, no API key, no DeepSeek Harness runtime**.
All 40 tests (8 files, gates A–K) run against the Fake provider and in-memory stores.
Raw TAP evidence: `docs/reports/test-report-round1.txt`.

## Repository layout

```text
src/contracts/    service + provider contracts (06)
src/domain/       core entities, safety rules, events, pack contract (07–10)
src/services/     contract implementations
src/application/  runtime, flows, publication gate, traces
src/providers/    reasoning / persistence / retrieval / knowledge / fixtures
domain-packs/     weight-management/ , rhinitis/   (self-contained, pluggable)
tests/            keyless suites mapped to Acceptance Gates A–K
docs/             architecture, schema, ADRs, reports (acceptance matrix, change-surface, swap, coupling)
fixtures/         synthetic patients + knowledge sources (12, 11)
```

See `docs/architecture.md` for the diagram and `docs/reports/acceptance-matrix.md` for the
PASS/FAIL/NOT RUN matrix against `05-ACCEPTANCE-CRITERIA.md`.

## Deviations (documented)

Environment forced several toolchain deviations — see `docs/adr/adr-001..005.md` and
`HARNESS-BASELINE.md` (Node v20.19.0, no pnpm, no network, offline TypeScript reuse, node:test,
JSON-file persistence, term-overlap retrieval).
