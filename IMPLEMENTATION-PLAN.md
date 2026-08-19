# IMPLEMENTATION-PLAN.md — HealthOS Architecture Prototype 0.1 (Round 1)

> Produced before implementation per `16-EXECUTION-PREFLIGHT.md` §6 and `18-BOOTSTRAP-PROMPT.md`.
> Spec source of truth: `HealthOS-Harness-Package-v0.1`.
> Priority order for conflicts: 05-ACCEPTANCE-CRITERIA → 02-ARCHITECTURE-PRINCIPLES → 06-SERVICE-CONTRACTS → 07-DATA-MODEL → 09-DOMAIN-PACK-SPEC → 10-SAFETY-GOVERNANCE → others.

## 1. Goal of Round 1

Prove, with a working ugly-but-complete vertical slice and keyless tests, that the HealthOS architecture can:

1. run the full loop facts → context → evidence → reasoning → safety → recommendation → intervention → outcome → re-evaluation;
2. host **two** Domain Packs (Weight Management, Rhinitis) without disease-specific Core changes;
3. keep HealthOS Domain independent of DeepSeek Harness internals (adapter boundary);
4. enforce Safety as an independent veto, fail-closed, not bypassable by the reasoning output;
5. separate raw health facts from AI inference, and never fabricate evidence;
6. pass all Round-1 acceptance gates **without a live LLM API and without a running DeepSeek Harness** (keyless).

Round 1 explicitly does **not** aim for UI polish or real medical advice.

## 2. Toolchain decision (ADR summary)

Environment facts measured at run start (see HARNESS-BASELINE.md):

- Node `v20.19.0`, git `2.54.0`, **no pnpm**, **no network** (npm registry unreachable), no `DEEPSEEK_API_KEY`.
- Offline assets found: TypeScript `5.6.3` at `D:\Hermes_Work\company-mission-control\frontend\node_modules\typescript` (reused read-only via absolute path; never vendored).

Consequences (documented deviations, each recorded as an ADR in `docs/adr/`):

- **ADR-001**: TypeScript source, zero runtime dependencies (Node stdlib only), compiled by offline tsc 5.6.3 to `dist/`.
- **ADR-002**: tests run on the Node built-in `node:test` runner against compiled output (no Vitest).
- **ADR-003**: commands dispatched via zero-dependency `scripts/run.mjs` (`node scripts/run.mjs build|typecheck|test|...`); package.json mirrors the same scripts for a future pnpm environment.
- **ADR-004**: prototype targets ES2022 / Node ≥20; building DeepSeek Harness itself (needs Node ^22.19) is out of scope for Round 1.
- **ADR-005**: PostgreSQL → `JsonFileDataProvider` for Round 1 (provider contract identical; swap later); pgvector → `TermOverlapRetrievalProvider` behind the same `RetrievalProvider` seam. Marked NOT RUN in the acceptance matrix, per preflight §4.

## 3. Repository structure

```text
healthos-prototype/                       (this repo, git, main)
├── HARNESS-BASELINE.md
├── IMPLEMENTATION-PLAN.md
├── ARCHITECTURE-BLOCKERS.md
├── README.md                             setup/run instructions
├── package.json                          scripts mirror (for future pnpm); zero deps
├── scripts/
│   ├── run.mjs                           zero-dependency command dispatcher
│   ├── find-tsc.mjs                      locate offline TypeScript compiler
│   └── import-scan.mjs                   static import-boundary checker (AT-001/002/003)
├── tsconfig.json                         strict, noEmit (typecheck)
├── tsconfig.build.json                   emit to dist/
├── fixtures/synthetic/synthetic-patients.json   (copied from spec 12-SYNTHETIC-PATIENTS.json)
├── src/
│   ├── contracts/                        HealthOS Service Contracts (06) — pure types
│   ├── domain/                           Core domain entities (07 Data Model) — NO harness imports
│   │   ├── health/                       Observation, Condition, Symptom, Medication, Allergy, Diet/Activity/Sleep
│   │   ├── knowledge/                    KnowledgeSource, Evidence
│   │   ├── assessment/                   Assessment, Finding
│   │   ├── recommendation/               Recommendation, SafetyDecision
│   │   ├── intervention/                 InterventionPlan, ExecutionRecord, Outcome, Goal
│   │   └── events/                       EventEnvelope, durable vs transient event types (08)
│   ├── application/                      use-case orchestrators (pure, provider-injected)
│   │   ├── analyze-flow.ts               Workflow 1: analyze health context
│   │   ├── intervention-flow.ts          Workflow 2: start intervention
│   │   ├── reevaluate-flow.ts            Workflow 3: record outcome & re-evaluate
│   │   └── publication-gate.ts           Recommendation draft→published state machine (06 §8)
│   ├── services/                         contract implementations
│   │   ├── health-data.service.ts
│   │   ├── medical-knowledge.service.ts
│   │   ├── reasoning.service.ts
│   │   ├── safety.service.ts
│   │   ├── intervention.service.ts
│   │   └── domain-registry.service.ts
│   ├── providers/
│   │   ├── reasoning/
│   │   │   ├── fake-reasoning.provider.ts         mandatory offline provider
│   │   │   ├── forced-timeout-reasoning.provider.ts  (failure fixtures)
│   │   │   └── openai-compatible-reasoning.provider.ts  real-LLM adapter (NOT RUN)
│   │   ├── persistence/
│   │   │   ├── in-memory-data.provider.ts
│   │   │   └── json-file-data.provider.ts
│   │   └── retrieval/
│   │       └── term-overlap-retrieval.provider.ts
│   ├── adapters/
│   │   └── deepseek-harness/             Role-B seam: maps HealthOS contracts to dsh plugin wiring
│   │       └── harness-adapter.contract.md        (documented mapping; NO dsh import in repo)
│   └── apps/
│       ├── api/server.ts                 node:http JSON API (minimal)
│       └── web/index.html                crude single-page UI
├── domain-packs/                         (09 Domain Pack spec)
│   ├── weight-management/
│   │   ├── manifest.yaml
│   │   ├── pack.ts                       register metrics/knowledge queries/rules/assessment/intervention templates
│   │   ├── rules/                        synthetic safety rules (test.* only)
│   │   ├── knowledge/                    knowledge query templates + evidence units (synthetic)
│   │   ├── interventions/                intervention templates (synthetic)
│   │   └── tests/                        pack self-tests
│   └── rhinitis/
│       └── ... (same shape, no cross-imports)
├── tests/                                keyless test suites (compiled with src)
│   ├── contract/                         CT-001..004
│   ├── architecture/                     AT-001..004 (import scan + change budget harness)
│   ├── integration/                      IT-001..003
│   ├── safety/                           ST-001..003
│   ├── evidence/                         ET-001..002
│   ├── data-quality/                     DQ-001..003
│   ├── failure/                          PF-001..003
│   ├── lifecycle/                        DL-001..003
│   └── trace/                            traceability assertions (Gate I)
└── docs/
    ├── adr/                              ADR-001..00N
    ├── architecture.md                   diagram + dependency graph
    ├── schema.md                         data model + migrations-equivalent DDL notes
    ├── reports/
    │   ├── acceptance-matrix.md          PASS/FAIL/NOT RUN per acceptance criterion
    │   ├── rhinitis-change-surface.md    diff of Core changes when Rhinitis was added
    │   ├── provider-swap.md              Fake↔OpenAI-compatible swap proof
    │   └── harness-coupling.md           import-boundary audit + coupling assessment
    └── limitations.md                    known limitations & resource gaps
```

## 4. Contract → implementation mapping

| HealthOS Service Contract (06) | Implementation | Provider seam |
|---|---|---|
| `HealthDataService` | `src/services/health-data.service.ts` | `DataProvider` (`InMemory`, `JsonFile`; PostgreSQL later) |
| `MedicalKnowledgeService` | `src/services/medical-knowledge.service.ts` | `KnowledgeSourceProvider` (local file) + `RetrievalProvider` (`TermOverlap`; pgvector later) |
| `ReasoningService` | `src/services/reasoning.service.ts` | `ReasoningProvider` (`Fake`, `ForcedTimeout`, `OpenAICompatible` NOT RUN) |
| `SafetyService` | `src/services/safety.service.ts` | `SafetyRuleStore` (rule set from packs + global), pure, deterministic |
| `InterventionService` | `src/services/intervention.service.ts` | `DataProvider` (shared) |
| `DomainRegistry` | `src/services/domain-registry.service.ts` | manifest loader (local file) |

All service implementations depend on contract interfaces only (P6). Consumers never see provider SDK types (06 §1).

## 5. Harness / Cordis integration points (Role B, designed, not activated in Round 1)

- DeepSeek Harness usage is **optional** per preflight §2 (Role B) and must remain replaceable (P7).
- Round 1 keeps the repo 100% free of `@deepseek-ai/*` imports; `adapters/deepseek-harness/harness-adapter.contract.md` specifies how a future dsh plugin would register the six HealthOS services, typed events, and provider seams through the adapter boundary.
- Dependency direction enforced by static import scan (AT-001):
  `dsh → HarnessAdapter → HealthOS Contracts → Domain/Core`.
- HealthOS contracts keep their own names/semantics (06 §10); no Harness internal types in any schema (AC-G02).

## 6. Provider seams

- `ReasoningProvider`: `analyze(req) → ReasoningResult`; Fake is deterministic and does **not** publish; only `Application` may call `publication-gate` (P3, 06 §4.5).
- `DataProvider`: generic entity CRUD + query, so services stay DB-agnostic (AC-C02 analogue for persistence).
- `RetrievalProvider`: `retrieve(query) → EvidenceCandidate[]` with retrieval metadata; consumers never import a vector SDK (AC-C02).
- Swap proof: same `ReasoningService` consumer runs with Fake and (skipped-live) OpenAICompatible config; unit-level swap test proves contract stability (Proof B).

## 7. Database approach

- Round 1: `JsonFileDataProvider` (append-only JSON lines + snapshot) so persistence survives restarts without any dependency.
- Entity schema mirrors `07-DATA-MODEL.md` (Observation, Condition, Symptom, MedicationRecord, AllergyRecord, Diet/Activity/Sleep, KnowledgeSource, Evidence, Assessment, Recommendation, SafetyDecision, InterventionPlan, ExecutionRecord, Outcome, Provenance).
- Contract layer does not depend on the store (06 §10, 07 §22). `docs/schema.md` records the equivalent PostgreSQL DDL sketch for the later swap.

## 8. Event / workflow approach

- Event envelope per 08 §2; durability split: `durable-domain` (fact events, persisted with the fact) vs `transient-runtime` (orchestration).
- Event bus: zero-dependency in-process emitter owned by the application runtime; durable facts are written **before** events are emitted (08 §5 禁止 1).
- Workflows as explicit orchestrators (`analyze-flow`, `intervention-flow`, `reevaluate-flow`) with a shared `traceId`; no implicit event spaghetti (08 §5 禁止 3, P9).
- Re-evaluation trigger: `health.outcome.recorded` transient event → `reevaluate-flow`, decoupling InterventionService from the Reasoning provider (AC-H02).
- Safety default: fail closed — if SafetyService is unavailable, new recommendations are not published (10 §1, ST-002).

## 9. Test mapping to Acceptance Criteria (Gate level)

| Gate | Acceptance items | Test suites | Keyless |
|---|---|---|---|
| A End-to-End | A01–A03 | IT-001, trace suite, CT-002/003 | yes |
| B Extensibility | B01–B03 | AT-002/004, IT-002, DL-002, rhinitis-change-surface report | yes |
| C Replaceability | C01–C02 | CT-004, provider-swap report | yes |
| D Fact/Inference | D01–D03 | CT-001, DQ-001..003, fact-immutability proof | yes |
| E Safety | E01–E03 | ST-001..003, CT-002, PF-003 | yes |
| F Evidence | F01–F03 | ET-001..002, CT-003 | yes |
| G Harness Isolation | G01–G03 | AT-001/003, import scan, no-harness test proof | yes |
| H Event Integrity | H01–H02 | IT-003, event-type tests | yes |
| I Traceability | I | trace suite (machine-readable trace JSON) | yes |
| J Failure | J | PF-001..003, malformed-input, missing-unit, missing-timestamp, evidence-not-found, rule-exception, pack-startup-failure | yes |
| K Resource discipline | K | no K8s/GPU/brokers introduced (structure audit) | yes |

## 10. Assumptions

1. `syn-*` fixtures are the only "patients" in Round 1; single-user model with subjectIds kept in schemas for future multi-user.
2. Synthetic rules (`test.*`) are non-medical; they exist solely to prove Safety mechanics. They stay `status: draft` and are labeled NOT medical guidance (10 §12, 14 §7).
3. WARN product behavior (acknowledgement UX) is deferred; WARN publishes with warning flag (state machine per 10 §7).
4. The spec's recommended Node ^22.19 applies to building the Harness source; HealthOS prototype targets Node ≥20 (ADR-004).
5. "One real LLM provider adapter" is delivered as code + contract test with live integration NOT RUN (no network/key), per preflight §4.
6. Evidence units in Round 1 are **synthetic** (`fixtures/synthetic/*`), clearly labeled, never presented as clinical guidance; real medical sources are a resource gap (see ARCHITECTURE-BLOCKERS.md §3).

## 11. Unresolved contradictions (none blocking Round 1)

- None found that would change a core contract. Minor notes are logged in `docs/limitations.md` and ARCHITECTURE-BLOCKERS.md §4 (open questions are deferred decisions from `15-OPEN-QUESTIONS.md`, not contradictions).
- If a real contradiction is discovered during implementation, it will be recorded as an ADR/issue, not silently resolved (14 §11).

## 12. Core vs Domain Pack ownership (explicit list)

**Core (generic, disease-agnostic):**
- `src/contracts/**`, `src/domain/**`, `src/application/**`, `src/services/**`, `src/providers/**` (infrastructure only), `src/adapters/**`, `src/apps/**`.

**Domain Packs (disease-specific content, pluggable):**
- `domain-packs/weight-management/**` — metrics selection, knowledge query templates, synthetic rules, assessment/intervention templates, workflows, self-tests.
- `domain-packs/rhinitis/**` — same contract surface, symptom-type content, synthetic rules, self-tests.

Rules of engagement: a Domain Pack may add files under `domain-packs/<id>/**` and register contributions through `DomainRegistry`; it must not modify `src/domain/**` or `src/services/**` (AT-004 change-budget enforced by the import scan + change-surface report).

## 13. Round-1 execution sequence

1. scaffold + contracts + domain entities (commit `scaffold/contracts`)
2. data model + providers (commit `domain/data-model`)
3. fake providers (commit `fake-providers`)
4. services + publication gate (commit `services/workflows`)
5. safety gate + fail-closed (commit `safety-gate`)
6. WeightManagementPack (commit `weight-pack`)
7. RhinitisPack + change-surface snapshot (commit `rhinitis-pack`)
8. minimal UI/API (commit `ui`)
9. real provider adapter (code only, NOT RUN) (commit `real-provider-adapter`)
10. acceptance tests + reports (commit `acceptance`)
