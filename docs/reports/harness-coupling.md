# Harness-Coupling Report — AC-G01..G03 (Proof E)

## Question

Does HealthOS depend on DeepSeek Harness internals, and can it be built/tested without a
running dsh?

## Coupling audit

| Dimension | Result |
|---|---|
| `@deepseek-ai/*` / `@cordisjs/*` / `cordis` / `dsh` imports in `src/` and `domain-packs/` | **0** (AT-001 static scan + import-scan CLI) |
| Harness types in the health data schema | none (`src/domain/types.ts` has no deepseek/harness/session identifiers — AC-G02) |
| Core tests requiring a dsh runtime | none — the entire keyless suite runs under plain `node:test` (AC-G03/Proof E) |
| API key required to run tests | no (`DEEPSEEK_API_KEY` unset; Fake provider is the default) |
| Harness-specific objects persisted | none — all collections are HealthOS entities |

## How Role-B integration is designed (not activated)

Per `16-EXECUTION-PREFLIGHT.md` §2, Round 1 uses Role A (coding agent). Role B (running HealthOS
inside dsh) is intentionally **not activated** so the repo stays Harness-free and testable.
The planned seam is documented in
`src/adapters/deepseek-harness/harness-adapter.contract.md` (see below), mapping:

```text
dsh plugin tree → HarnessAdapter → HealthOS service contracts → domain/core
```

Dependency direction (P7) is enforced by the static import scan, so a future adapter cannot
leak into the domain.

## Harness adapter contract (designed seam)

The adapter would expose six HealthOS services as dsh services, subscribe HealthOS events via
dsh typed events, and resolve providers through dsh's provider registry — while keeping
HealthOS contract names/semantics HealthOS-owned (06 §10). No dsh types enter HealthOS domain
or schema. This file intentionally imports nothing from `@deepseek-ai/*`.

## Conclusion

HealthOS Domain is fully decoupled from DeepSeek Harness. The Harness is a replaceable
runtime/adapter (P7); Round-1 proof is the no-Harness test run itself (Proof E).
