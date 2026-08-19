# ARCHITECTURE-BLOCKERS.md — HealthOS Architecture Prototype 0.1 (Round 1)

## Blockers

```yaml
blockers: []
```

No architecture-blocking issue was found in the v0.1 specification package during the Round-1 planning pass.

Concretely verified against the stop conditions of `16-EXECUTION-PREFLIGHT.md` §7:

| Stop condition | Verdict | Basis |
|---|---|---|
| Required medical rule missing | Not a blocker | Spec explicitly defers all real medical rules to a later Medical Knowledge phase; Round 1 uses labeled synthetic fixtures (`test.*` rules, `syn-*` patients). |
| A real clinical threshold would need to be invented | Not a blocker | No real threshold is required by any acceptance gate; architecture tests run on synthetic values. |
| Specification contradiction changes a core contract | Not a blocker | No contract-level contradiction found; minor notes go to `docs/limitations.md`. |
| Harness internal API would leak into HealthOS Domain | Not a blocker | Dependency direction is enforced by static import scan (AT-001); Round 1 contains zero `@deepseek-ai/*` imports. |
| Adding Rhinitis requires disease-specific Core changes | Not a blocker | Rhinitis is planned strictly as `domain-packs/rhinitis/**` + registry contributions; change-surface report will prove it (AT-004). |
| Safety cannot be enforced independently | Not a blocker | SafetyService is a deterministic, provider-independent gate; fail-closed default; publication requires a valid SafetyDecision (06 §8, 10 §1). |
| A provider dependency cannot be abstracted behind the agreed Contract | Not a blocker | All providers implement contract interfaces; swap proofs planned (CT-004, provider-swap report). |

## Resource gaps (NOT blockers — architecture continues, medical content is marked missing)

Real medical content required by the product but **not present in the v0.1 package** and **not invented here**:

- Weight Management authoritative sources / Medical Knowledge Pack (guidelines, evidence units).
- Rhinitis authoritative sources / Medical Knowledge Pack.
- Real red-flag symptom lists, referral timeframes, contraindications, drug–food interactions, diagnosis thresholds, population restrictions.
- Medical coding system selection (SNOMED CT / ICD / LOINC / UCUM) and mapping.
- Medical Golden Cases and professional review workflow.

These are the explicitly deferred items from `00-README.md`, `10-SAFETY-GOVERNANCE.md` §14, `07-DATA-MODEL.md` §23, and `15-OPEN-QUESTIONS.md`. All synthetic fixtures are labeled `synthetic` / `test.*` and are never presented as clinical guidance.

## Environment gaps (NOT blockers — recorded, worked around)

- No network and no API key → real LLM adapter integration, PostgreSQL and pgvector run are recorded NOT RUN (see HARNESS-BASELINE.md).
- No pnpm/Vitest → documented deviations ADR-001..005 (zero-dependency toolchain).

## Open questions (deferred by the spec, not blocking Round 1)

Copied from `15-OPEN-QUESTIONS.md`: product/medical boundary, jurisdiction & compliance, terminology licensing, identity/privacy model, production stack. Each is tracked in `docs/limitations.md` for later closure.
