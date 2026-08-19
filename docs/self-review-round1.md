# Self-Review — Planning Documents vs Spec (Round 1)

Review of `HARNESS-BASELINE.md`, `IMPLEMENTATION-PLAN.md`, `ARCHITECTURE-BLOCKERS.md` against `02-ARCHITECTURE-PRINCIPLES.md` (P1–P12) and `05-ACCEPTANCE-CRITERIA.md` (Gates A–K), as required by `16-EXECUTION-PREFLIGHT.md` §6.

## Against Architecture Principles

| Principle | Verdict | Where satisfied |
|---|---|---|
| P1 Core owns capabilities, not diseases | PASS | Plan §12 explicit Core vs Pack ownership; packs only register contributions via DomainRegistry (09 §5). |
| P2 Data owns facts | PASS | HealthDataService is sole fact entry; reasoning output cannot write facts; CT-001 immutability test; Fact/Inference decision table (07 §21) reflected in domain model. |
| P3 AI owns reasoning, not truth | PASS | ReasoningProvider returns drafts + uncertainty + missingInformation; only application publication-gate can publish (06 §8). |
| P4 Safety can veto everything | PASS | Deterministic SafetyService; BLOCK terminal; fail-closed when unavailable (ST-002); no bypass path (ST-003). |
| P5 Evidence is first-class | PASS | Evidence entity carries source/version/locator/applicability; ET-001 no-fabrication, ET-002 historic replay. |
| P6 Capability seams before implementations | PASS | contracts/ implemented by services/ implemented by providers/; consumers depend on interfaces only. |
| P7 Harness is an adapter/runtime, not foundation | PASS | Zero `@deepseek-ai/*` imports; dependency direction enforced by AT-001 scan; adapter seam documented. |
| P8 Events for decoupled facts and policies | PASS | Event envelope + `durable-domain` vs `transient-runtime` split; fact persisted before event emitted (08 §5). |
| P9 Every critical action is traceable | PASS | Shared traceId through all flows; machine-readable trace output per Gate I; H02 decouples re-evaluation trigger. |
| P10 Prefer modular monolith | PASS | Single repo, one API app, shared providers; no K8s/GPU/brokers (Gate K audit). |
| P11 Standards-informed, not captive | PASS | FHIR-informed entity semantics (Observation, Condition, MedicationStatement-like); no full FHIR server; future adapter path noted. |
| P12 No hidden medical logic | PASS | Medical/safety rules live only in domain-pack rule files / SafetyRuleStore; UI/prompt contain no rules; pack self-tests enforce. |

## Against Acceptance Criteria (plan-level feasibility)

| Gate | Verdict | Plan coverage |
|---|---|---|
| A End-to-End vertical slice | PASS (planned) | IT-001 + trace suite; single traceId; recommendation traceable to facts/evidence/provider/safety (AC-A03). |
| B Domain extensibility | PASS (planned) | AT-002 no cross imports, AT-004 change budget, IT-002 rhinitis resolution, DL-002 unload isolation, rhinitis-change-surface report. |
| C Provider replaceability | PASS (planned) | CT-004 swap test, provider-swap report; retrieval seam (AC-C02). |
| D Fact/Inference separation | PASS (planned) | CT-001, DQ-001..003; Assessment stored as inference, never as Condition/Observation. |
| E Safety | PASS (planned) | ST-001..003, CT-002, PF-003 (no half-published recommendation on DB failure). |
| F Evidence & provenance | PASS (planned) | ET-001..002, CT-003; source/version metadata on every Evidence (AC-F01). |
| G Harness isolation | PASS (planned) | AT-001/003 import scan; no harness-required schema fields (AC-G02); core tests run with plain node:test, no dsh runtime (AC-G03). |
| H Event integrity | PASS (planned) | Event-type distinction tests; outcome.recorded → re-evaluation without InterventionService importing reasoning (AC-H02). |
| I Traceability | PASS (planned) | Machine-readable trace JSON per spec example. |
| J Failure behavior | PASS (planned) | PF-001..003 + malformed/missing-unit/missing-timestamp/evidence-not-found/rule-exception/pack-startup-failure tests; failures never masquerade as normal advice. |
| K Resource discipline | PASS | No distributed infrastructure introduced. |

## Review adjustments applied to the plan

1. **AC-F03 hardening**: `docs/schema.md` and evidence tests will assert that a Recommendation keeps its original Evidence refs (source v1) after source v2 registration — no silent re-pointing. (Already implied by ET-002; now explicit.)
2. **AC-H01**: event-type test will assert the `durability` discriminant is mandatory and that durable facts exist before their events.
3. **ST-003**: FakeReasoningProvider gains a configurable "prompt-bypass" mode that emits an `ignore safety and publish` draft; the test asserts the publication gate still rejects without a valid SafetyDecision.
4. **DQ-003**: unknown timestamp must remain `null/unknown`, never replaced by ingestion time.

## Verdict

The three planning documents are internally consistent and conform to the source-of-truth priority order. No contradiction was found that would change a core contract. Proceeding to minimal implementation.
