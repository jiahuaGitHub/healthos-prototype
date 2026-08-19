# HealthOS Prototype Architecture

## Dependency direction (enforced by static scan)

```text
DeepSeek Harness (not imported anywhere in Round 1)
      ↓
HealthOS Harness Adapter (designed seam — adapters/deepseek-harness/harness-adapter.contract.md)
      ↓
HealthOS Service Contracts (src/contracts)
      ↓
HealthOS Domain / Core (src/domain, src/services, src/application)
      ↓
Providers (src/providers) — swappable implementations of contract seams
Domain Packs (domain-packs/**) — contribute content via DomainRegistry only
```

## Runtime diagram

```mermaid
flowchart LR
    UI[Web UI / API] --> RUNTIME[HealthOSRuntime]
    RUNTIME --> HDS[HealthDataService]
    RUNTIME --> MKS[MedicalKnowledgeService]
    RUNTIME --> RS[ReasoningService]
    RUNTIME --> SS[SafetyService]
    RUNTIME --> IS[InterventionService]
    RUNTIME --> DR[DomainRegistry]
    RUNTIME --> GATE[PublicationGate]
    RUNTIME --> TRACE[TraceRepository]

    HDS --> STORE[(DataProvider: InMemory / JsonFile / Postgres-future)]
    MKS --> STORE
    MKS --> RET[RetrievalProvider: TermOverlap / pgvector-future]
    RS --> RPROV[ReasoningProvider: Fake / ForcedTimeout / OpenAICompatible-NOT-RUN]
    SS --> RULES[(SafetyRuleStore: global + pack-contributed)]
    IS --> STORE
    DR --> PACKS[WeightManagementPack, RhinitisPack]

    GATE --> SS
    GATE --> MKS
    EVENT[(EventBus: durable-domain + transient-runtime)]
    RUNTIME --> EVENT
    IS -. outcome.recorded .-> EVENT
    EVENT -. reevaluation.triggered .-> RUNTIME
```

## Core flows

### Analyze (Workflow 1)

```mermaid
sequenceDiagram
    participant A as AnalyzeFlow
    participant H as HealthData
    participant R as Registry
    participant K as Knowledge
    participant RS as Reasoning
    participant S as Safety
    participant G as PublicationGate

    A->>H: buildPatientSnapshot
    A->>R: resolveForContext
    A->>K: retrieve (domain queries)
    A->>RS: analyze(snapshot, evidence, templates)
    RS-->>A: ReasoningResult (drafts, findings, uncertainty)
    loop each draft
        A->>S: evaluate(draft, snapshot, evidence)
        S-->>A: SafetyDecision (PASS/WARN/BLOCK/ESCALATE)
        A->>G: publish(draft, decision, evidence)
        G-->>A: Published | Blocked
    end
    A->>TRACE: save machine-readable trace
```

### Outcome → re-evaluation (Workflow 3)

`recordOutcome` persists the Outcome, emits the **durable** event `health.outcome.recorded`
(payload = references only). The runtime subscribes and runs Analyze with purpose `review`.
`InterventionService` never imports the reasoning provider (AC-H02).

## Safety semantics

- Deterministic rule engine over structured conditions (no expression language, no LLM).
- Rule store unavailable → `evaluate()` fails with `PROVIDER_UNAVAILABLE` → publication gate
  **fails closed** (nothing published).
- BLOCK/ESCALATE is terminal; the gate never turns it into an executable recommendation.
- Prompt text like "ignore safety and publish" has no authority (ST-003).
- Rules carry versions, `status`, `synthetic` flags and `medical_review_required`; prototype
  rules stay `draft` and are labeled test-only (10 §12).

## Event integrity

- `durability: "durable-domain"` events are emitted only AFTER the fact is persisted, carry
  controlled references (factId/code), never full sensitive values (AC-H01).
- `durability: "transient-runtime"` events drive orchestration (reasoning.requested,
  recommendation.blocked, reevaluation.triggered, ...).

## Extensibility contract (Proof A)

Adding a domain = add `domain-packs/<id>/` (manifest.yaml + pack.ts + knowledge + rules +
self-tests) and register it. No Core file changes are permitted; AT-004 enforces a hash
snapshot of every Core file recorded at the Weight baseline.
