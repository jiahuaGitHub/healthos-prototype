# Provider-Swap Report — Proof B (AC-C01)

## Claim

Business code depends on `ReasoningService` (contract), never on a concrete provider.
Swapping the reasoning provider changes only provider configuration/packages.

## Providers implementing the same `ReasoningProvider` contract

| Provider | File | Used by | Live in Round 1? |
|---|---|---|---|
| `FakeReasoningProvider` | `src/providers/reasoning/fake-reasoning.provider.ts` | all keyless tests | yes |
| `ForcedTimeoutReasoningProvider` | `src/providers/reasoning/forced-timeout-reasoning.provider.ts` | failure tests (PF-001) | yes (as fixture) |
| `OpenAICompatibleReasoningProvider` | `src/providers/reasoning/openai-compatible-reasoning.provider.ts` | real LLM (config-only) | **NOT RUN** (no network/key) |

All three are interchangeable at `new HealthOSRuntime({ reasoningProvider })` — no business
code changes.

## Evidence

- **CT-004**: the same `ReasoningServiceImpl` instance (the real service used by flows) is
  constructed with ForcedTimeout → `analyze` throws structured `PROVIDER_UNAVAILABLE`; then
  `setProvider(FakeReasoningProvider)` on the **same** consumer → `analyze` returns drafts.
- **Runtime-level swap**: a runtime built with ForcedTimeout fails the full flow cleanly
  (PF-001) while the default runtime passes the full flow (IT-001).
- **AC-C02**: consumers access retrieval only through `MedicalKnowledgeService.retrieve`;
  swapping `TermOverlapRetrievalProvider` for pgvector later touches only the provider package.

## Swap configuration (future)

```text
HEALTHOS_LLM_PROVIDER=fake | openai-compatible
HEALTHOS_LLM_BASE_URL=...
HEALTHOS_LLM_MODEL=...
# api key injected via environment/secret store, never committed
```

## Contract stability check

The following were **unchanged** across provider variants (per acceptance matrix): domain
entities, intervention business rules, HealthDataService contract, SafetyService contract,
Domain Pack contracts.

## NOT RUN disclosure

Live calls to the OpenAI-compatible adapter were not executed (no network, no API key —
`HARNESS-BASELINE.md`). The adapter is compile-time contract-conformant and includes structural
validation of provider output before it can be used by the publication gate.
