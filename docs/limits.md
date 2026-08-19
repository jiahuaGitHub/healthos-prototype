# Known Limitations & Resource Gaps — Round 1

## Medical content (resource gaps — deliberately NOT invented)

The v0.1 spec package contains **no real medical content**. Round 1 therefore ships only
clearly-labeled synthetic fixtures and must not be read as clinical guidance:

- No authoritative Weight Management or Rhinitis knowledge packs (real sources, versions, evidence).
- No red-flag symptoms, referral timeframes, contraindications, drug–food interactions,
  diagnosis thresholds, or population restrictions.
- No medical coding system selection (SNOMED CT / ICD / LOINC / UCUM) or mappings.
- No Medical Golden Cases, no professional review workflow, no `medical_review_required`
  execution (schema field exists; review status is `synthetic-test-only`).

These are tracked in `ARCHITECTURE-BLOCKERS.md` §Resource gaps and `15-OPEN-QUESTIONS.md`.

## Environment-driven limitations

- **No network / no API key** → live LLM adapter (`OpenAICompatibleReasoningProvider`),
  PostgreSQL provider, and pgvector retrieval are written/seamed but **NOT RUN** in Round 1
  (recorded in the acceptance matrix with reasons).
- **Node v20.19.0** (spec wants ^22.19 for Harness source builds) → documented in ADR-004;
  building dsh from source is out of Round-1 scope.
- **pnpm/Vitest unavailable** → zero-dependency toolchain (ADR-001..003).

## Architecture/behavior limitations (honest)

1. **Single-process event bus** — durable events persist only as audit entries; a restart loses
   transient orchestration events. Acceptable for the modular-monolith prototype (P10); a
   durable outbox belongs to the PostgreSQL provider phase.
2. **Term-overlap retrieval** is a placeholder seam, not semantic search; retrieval score is
   explicitly not an evidence grade.
3. **WARN product behavior** (user acknowledgement) is deferred — WARN publishes with a warning
   flag only (10 §7 open item).
4. **ESCALATE** produces a blocked/escalated recommendation and a `human-escalation` required
   action, but there is no human review UI yet.
5. **Single-user** — subjectIds exist everywhere, but there is no identity/consent layer
   (deferred per 15-OPEN-QUESTIONS.md).
6. **FakeReasoningProvider is deterministic**, proving the seam; it is not a substitute for a
   real reasoning engine.
7. **No multi-tenant encryption, export/delete, or audit retention** policies yet.
8. **JSON-file persistence** is fine for tests/demo; use the PostgreSQL provider in the next phase.

## Known failure behaviors (by design, verified by tests)

- LLM timeout → structured `PROVIDER_UNAVAILABLE`; nothing published (PF-001).
- Retrieval failure → `completeness: "unknown"`; nothing published (PF-002).
- DB failure → structured error; no half-published recommendation (PF-003).
- Evidence missing/insufficient → no fabricated references; evidence-insufficient state (ET-001).
- Safety unavailable → fail closed; `safety.failed` + `recommendation.blocked` events (ST-002).
- Malformed input, unknown unit/time, conflicting facts → surfaced as validation/data-quality
  signals, never silently "fixed".
