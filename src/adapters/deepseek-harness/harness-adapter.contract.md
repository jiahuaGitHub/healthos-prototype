# HealthOS Harness Adapter — Role-B contract (designed seam, not activated)

> This file is the **design** for integrating HealthOS into a running DeepSeek Harness (Role B,
> `16-EXECUTION-PREFLIGHT.md` §2). It intentionally contains **zero** `@deepseek-ai/*` imports:
> a future adapter package may depend on dsh, but HealthOS domain/core never will (P7, AC-G01).

## Boundary

```text
DeepSeek Harness (plugin tree, typed events, provider registry)
      ↓
healthos-harness-adapter   ← the ONLY place dsh types may appear
      ↓
HealthOS Service Contracts (src/contracts)
      ↓
HealthOS Domain / Core (src/domain, src/services, src/application)
```

## Mapping table

| HealthOS capability | Harness mechanism | Notes |
|---|---|---|
| `HealthDataService` | dsh service contribution | contract stays HealthOS-owned |
| `MedicalKnowledgeService` | dsh service + provider seam | retrieval provider resolved via dsh provider registry |
| `ReasoningService` | dsh service + provider seam | Fake default; real provider via config |
| `SafetyService` | dsh service | deterministic, provider-independent |
| `InterventionService` | dsh service | emits durable events |
| `DomainRegistry` | dsh plugin lifecycle hook | packs as dsh plugins registering via the adapter |
| Events | dsh typed events | HealthOS envelope (`durability`, `traceId`) preserved |
| Config | dsh config | never required fields in HealthOS schema |

## Rules

1. The adapter may import `@deepseek-ai/*`; HealthOS `src/**` and `domain-packs/**` may not
   (enforced by `scripts/import-scan.mjs`).
2. No Harness context/session objects are stored in HealthOS collections.
3. HealthOS services must remain constructible without the adapter (AC-G03) — the adapter is a
   thin wiring layer, not a factory the domain depends on.

## Status

Not implemented in Round 1 (Role A only). Implementing it later must not change any HealthOS
contract; any needed change is an ADR + contract update that benefits multiple domains.
