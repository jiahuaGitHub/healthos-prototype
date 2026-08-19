# Acceptance-Criteria Matrix — HealthOS Architecture Prototype 0.1 (Round 1)

Verified against `05-ACCEPTANCE-CRITERIA.md`. All gates were exercised **keyless**
(no DeepSeek Harness runtime, no live LLM API) via `node scripts/run.mjs test`.

## Gate A — End-to-End Vertical Slice

| Criterion | Result | Evidence |
|---|---|---|
| AC-A01 full loop facts→context→evidence→reasoning→safety→recommendation→intervention→outcome→re-evaluation | **PASS** | IT-001 (`tests/gate-a-e2e.test.ts`): analyze on syn-001 publishes; plan created, started, execution recorded, outcome recorded; re-evaluation ran and published again |
| AC-A02 one correlation/trace id per chain | **PASS** | IT-001: `outcome.traceId === recommendation.traceId === every safetyDecision.traceId`; trace record persisted |
| AC-A03 recommendation traceable to facts, evidence, provider, safety | **PASS** | IT-001: `factRefs`, `evidenceRefs`, `safetyDecisionRef` non-empty and resolvable; Gate-I trace test asserts full JSON shape |

## Gate B — Domain Extensibility

| Criterion | Result | Evidence |
|---|---|---|
| AC-B01 Rhinitis added without Core changes | **PASS** | AT-004 change-budget: hash snapshot of every Core file recorded at Weight baseline; zero diffs after Rhinitis. `git diff --stat <weight>..<rhinitis> -- src/` empty. IT-002 rhinitis resolves and publishes |
| AC-B02 remove one domain; other still runs | **PASS** | DL-002: unload Weight → Rhinitis resolves and analyzes; historical facts/recommendations preserved |
| AC-B03 no cross-domain imports | **PASS** | AT-002 static scan + AC-B03 test: packs never import each other's internals |

## Gate C — Provider Replaceability

| Criterion | Result | Evidence |
|---|---|---|
| AC-C01 LLM provider swap without business changes | **PASS** | CT-004: same `ReasoningServiceImpl` consumer runs with Fake and ForcedTimeout providers (runtime `setProvider`); full-flow swap; `OpenAICompatibleReasoningProvider` implements the same contract (compile-time), live call **NOT RUN** |
| AC-C02 retrieval seam; consumers don't touch vector SDK | **PASS** | AC-C02 test: consumers go through `MedicalKnowledgeService.retrieve`; import-scan proves no SDK imports |

## Gate D — Fact / Inference Separation

| Criterion | Result | Evidence |
|---|---|---|
| AC-D01 no silent mutation of observations | **PASS** | CT-001: facts byte-identical (serialized) before/after reasoning incl. blocked + review runs |
| AC-D02 AI inference stored as Assessment, not Condition | **PASS** | AC-D02 test: assessments exist, `conditions` collection empty |
| AC-D03 amending/revoking inference or facts doesn't corrupt originals | **PASS** | AC-D03 test: revocation is status-only; value preserved; history retained |

## Gate E — Safety

| Criterion | Result | Evidence |
|---|---|---|
| AC-E01 Safety veto (BLOCK ⇒ no executable state, no auto-start, reason recorded) | **PASS** | ST-001: BLOCK on syn-005 trigger; `publishedCount===0`; all recommendations `blocked`; plan creation rejected; rule id in `matchedRules`; `recommendation.blocked` event |
| AC-E02 publication requires valid Safety decision | **PASS** | CT-002: gate rejects missing decision and fail-closed decision with `SAFETY_BLOCKED` |
| AC-E03 missing evidence ⇒ no fabricated refs, explicit insufficient state | **PASS** | ET-001: no-match pack ⇒ 0 evidence items, `completeness:"partial"`, nothing published |

## Gate F — Evidence & Provenance

| Criterion | Result | Evidence |
|---|---|---|
| AC-F01 source identifier + version/date metadata | **PASS** | AC-F01 test: every candidate's source record has version; extractedAt present |
| AC-F02 evidence refs point to real records | **PASS** | CT-003: publication with `ev.does.not.exist` rejected `EVIDENCE_INSUFFICIENT` |
| AC-F03 historical recommendations keep original evidence after source update | **PASS** | ET-002: v1 evidence refs unchanged after v2 registration; originals still resolvable |

## Gate G — Harness Isolation

| Criterion | Result | Evidence |
|---|---|---|
| AC-G01 Domain must not import Harness internals | **PASS** | AT-001 static scan over domain/contracts/services/application/providers: 0 hits; `import-scan` OK |
| AC-G02 no harness-required schema fields | **PASS** | AC-G02 test: health schema (code only) has no deepseek/harness/session identifiers |
| AC-G03 core tests run without Harness runtime | **PASS** | Proof E: whole suite runs under plain `node:test`; test process loads no `@deepseek-ai`/`cordis` module; `DEEPSEEK_API_KEY` unset |

## Gate H — Event Integrity

| Criterion | Result | Evidence |
|---|---|---|
| AC-H01 durable vs transient event types distinct | **PASS** | AC-H01 test: `health.observation.recorded` durable (references only); `reasoning.requested`/`recommendation.published` transient |
| AC-H02 outcome.recorded triggers re-evaluation w/o InterventionService→Reasoning import | **PASS** | AC-H02 test: event subscription produced a new assessment; `intervention.service.ts` has no reasoning import (static) |

## Gate I — Traceability

| Criterion | Result | Evidence |
|---|---|---|
| Machine-readable trace per Gate-I JSON | **PASS** | Gate-I test asserts full key set incl. trace_id/facts/evidence/reasoning_provider/safety_decision/recommendation_id/intervention_id; persisted via TraceRepository |

## Gate J — Failure Behavior

| Criterion | Result | Evidence |
|---|---|---|
| LLM timeout | **PASS** | PF-001: structured `PROVIDER_UNAVAILABLE`; no stored recommendation |
| Retrieval unavailable | **PASS** | PF-002: `completeness:"unknown"`, nothing published |
| DB temporary failure | **PASS** | PF-003: structured error, no half-published recommendation |
| Malformed health input | **PASS** | Gate-J (gate-a): invalid status / subject mismatch → `VALIDATION_ERROR` |
| Missing unit | **PASS** | DQ-001: `unitUnknown` explicit, no invented unit |
| Missing timestamp | **PASS** | DQ-003: `effectiveAt` stays absent |
| Evidence not found | **PASS** | Gate-J (gate-h): `getEvidence`/`getSource` return null |
| Safety rule exception | **PASS** | Gate-J (gate-e): broken rule → fail-closed BLOCK with `rule-engine-error` |
| Domain Pack startup failure | **PASS** | Gate-J (gate-b): self-test failure → `DOMAIN_NOT_AVAILABLE`, descriptor FAILED |

## Gate K — Resource Discipline

| Criterion | Result | Evidence |
|---|---|---|
| No K8s / distributed tracing / brokers / microservices / GPU | **PASS** | single repo + single process + shared stores; nothing distributed introduced |

## Not run (environment-limited, recorded per preflight §4)

| Item | Reason |
|---|---|
| Real LLM provider live integration | no network, no `DEEPSEEK_API_KEY` (adapter code present, contract-tested) |
| PostgreSQL provider | driver install requires network (seam defined, DDL sketch in docs/schema.md) |
| pgvector retrieval | requires network + DB (seam defined) |
| Medical Golden Cases | resource gap — spec phase not shipped |

## Summary

- Gates A–K: **PASS** (keyless).
- NOT RUN items are explicit and environment-limited, not architecture failures.
- Medical content gates are out of scope by spec design (synthetic fixtures only).
