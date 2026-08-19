# HARNESS-BASELINE.md — HealthOS Architecture Prototype 0.1

> Filled from `17-HARNESS-BASELINE-TEMPLATE.md` at run start (Round 1).
> Rule honored: no secrets or API key values in this file.

```yaml
healthos_spec_version: "0.1"
execution_started_at: "2026-08-19T13:09:34+08:00"
harness:
  source: "npm-published runtime package (launcher at D:\\Hermes_Work\\deepseek-harness-runtime; NOT a git checkout)"
  version: "@deepseek-ai/dsh@0.1.0-rc.6 (resolved in runtime node_modules)"
  git_commit: "n/a — the runtime directory contains no .git; launcher package.json declares @deepseek-ai/dsh@^0.1.0-rc.6"
runtime:
  node: "v20.19.0 (win32 x64)"
  pnpm: "UNAVAILABLE — not installed; corepack download blocked (EPERM mkdir) and npm registry unreachable; see notes"
  os: "Microsoft Windows NT 10.0.26200.0 (AMD64)"
providers:
  reasoning: "FakeReasoningProvider (deterministic, offline, mandatory); OpenAICompatibleReasoningProvider adapter written but integration NOT RUN (no network, no API key); ForcedTimeoutReasoningProvider for failure tests"
  database: "InMemoryDataProvider + JsonFileDataProvider (zero-dependency persistence); PostgreSQLProvider NOT RUN (driver install requires network)"
  retrieval: "TermOverlapRetrievalProvider (zero-dependency keyword scorer over indexed Evidence units); pgvector-compatible seam defined; pgvector NOT RUN"
network:
  available: false
  evidence: "registry.npmmirror.com (npm config) and registry.npmjs.org both fail with 'base connection closed'; DNS for registry.npmjs.org resolves to 198.18.0.13 (intercepted)"
api_keys:
  deepseek_configured: false
  evidence: "DEEPSEEK_API_KEY environment variable not set (presence checked, value never read/logged)"
notes:
  - "Deviation ADR-001: TypeScript source, compiled with offline TypeScript 5.6.3 located at D:\\Hermes_Work\\company-mission-control\\frontend\\node_modules\\typescript (reused read-only, never copied into repo). No runtime dependencies at all (Node stdlib only)."
  - "Deviation ADR-002: tests use the Node.js built-in test runner (node:test) instead of Vitest, because Vitest is not installed and cannot be downloaded. Test files are TypeScript compiled to dist and executed with `node --test`."
  - "Deviation ADR-003: 'pnpm' command not usable in this environment; commands are exposed via zero-dependency `scripts/run.mjs` dispatcher and equivalent package.json scripts for future pnpm use."
  - "Deviation ADR-004: Node v20.19.0 is below the Harness source requirement (^22.19 / >=24). HealthOS prototype code targets ES2022 and runs on Node 20; the mismatch only affects building DeepSeek Harness itself, which Round 1 does not do."
  - "Role A (coding agent / implementation executor) is the only Harness role used in Round 1. Role B (runtime integration inside a running dsh) is designed as an adapter seam (adapters/deepseek-harness) but not activated; no dsh package is imported anywhere in the repo."
  - "PostgreSQL, pgvector and real LLM calls are recorded as NOT RUN in the acceptance matrix with explicit reasons (network/credentials unavailable), per 16-EXECUTION-PREFLIGHT.md §4."
```

## Round-1 constraint summary

| Capability | Status | Reason |
|---|---|---|
| Keyless core/service tests | RUN | node:test, offline |
| FakeReasoningProvider | RUN | deterministic fixture-driven |
| Real LLM provider adapter | NOT RUN | no network, no key (code present) |
| PostgreSQL provider | NOT RUN | driver install needs network |
| pgvector retrieval | NOT RUN | needs network; seam defined |
| JSON-file persistence | RUN | zero-dependency |
| Minimal web UI / API | RUN | node:http, zero-dependency |

## Version pinning rule

- Do not silently update the Harness runtime during this implementation run.
- If a Harness API changes or conflicts with this spec, log an ADR instead of rewriting HealthOS contracts around an unstable internal API (16-EXECUTION-PREFLIGHT.md §3).
