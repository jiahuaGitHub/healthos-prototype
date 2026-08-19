# HealthOS Data Model (Prototype 0.1) — schema notes

Round 1 persists through the `DataProvider` contract. PostgreSQL-equivalent DDL sketch below
for the future provider swap (ADR-005). Contract semantics are per `07-DATA-MODEL.md`.

## Collections (DataProvider contract)

| Collection | Entity | Notes |
|---|---|---|
| `persons` | Person | keyed by subjectId |
| `observations` | Observation | immutable once written; amend/revoke keep history |
| `conditions` | Condition | AI may NOT create these (AC-D02) |
| `symptoms` | Symptom | symptom-type domain data |
| `medications` | MedicationRecord | MedicationStatement-like |
| `allergies` | AllergyRecord | |
| `diets` / `activities` / `sleeps` | Diet/Activity/Sleep | |
| `*-history` | superseded fact versions | amend/revoke audit chain (byte-preserved) |
| `knowledge-sources` | KnowledgeSource | versioned; superseding keeps old records |
| `evidence` | Evidence | sourceId + locator + grade + synthetic flag |
| `assessments` | Assessment | AI/rule/human inference — NOT facts |
| `recommendations` | Recommendation | draft→evidence-bound→published/blocked |
| `safety-decisions` | SafetyDecision | decision + matchedRules + policySetVersion |
| `safety-rules` | SafetyRule | global + pack-contributed |
| `goals` | Goal | |
| `intervention-plans` | InterventionPlan | requires valid SafetyDecision |
| `execution-records` | ExecutionRecord | |
| `outcomes` | Outcome | new record, never an overwrite |
| `domain-descriptors` | DomainPackDescriptor | lifecycle REGISTERED/ACTIVE/UNLOADED/FAILED |
| `traces` | TraceRecord | Gate-I machine-readable trace |

## PostgreSQL DDL sketch (future provider)

```sql
CREATE TABLE observations (
  id          text PRIMARY KEY,
  subject_id  text NOT NULL,
  code        text NOT NULL,
  code_system text,
  value_kind  text NOT NULL,          -- quantity | code | text | boolean
  value_json  jsonb NOT NULL,         -- {value, unit?, unitUnknown?}
  effective_at timestamptz,           -- NULL = unknown (never filled with ingestion time)
  status      text NOT NULL,
  source      jsonb NOT NULL,         -- {type, ref}
  provenance  jsonb NOT NULL,
  version     int NOT NULL DEFAULT 1,
  created_at  timestamptz NOT NULL,
  updated_at  timestamptz NOT NULL,
  trace_id    text
);
CREATE INDEX idx_obs_subject_code ON observations (subject_id, code);
CREATE INDEX idx_obs_effective ON observations (subject_id, effective_at);

CREATE TABLE evidence (
  id            text PRIMARY KEY,
  source_id     text NOT NULL REFERENCES knowledge_sources(id),
  locator       jsonb,
  claim_summary text NOT NULL,
  evidence_grade text,
  applicability jsonb,
  extracted_at  timestamptz NOT NULL,
  extraction_method text NOT NULL,
  verified      boolean NOT NULL DEFAULT false,
  synthetic     boolean NOT NULL DEFAULT false
);

CREATE TABLE recommendations (
  id text PRIMARY KEY,
  subject_id text NOT NULL,
  domain_id text,
  status text NOT NULL,              -- published | published-with-warning | blocked | escalated | ...
  title text NOT NULL,
  rationale text,
  actions jsonb NOT NULL,
  fact_refs jsonb NOT NULL,
  evidence_refs jsonb NOT NULL,      -- immutable refs; survive source supersession (AC-F03)
  assessment_refs jsonb NOT NULL,
  safety_decision_ref text NOT NULL REFERENCES safety_decisions(id),
  workflow_ref text,
  trace_id text NOT NULL,
  created_at timestamptz NOT NULL
);

CREATE TABLE safety_rules (
  rule_id text PRIMARY KEY,
  version text NOT NULL,
  status text NOT NULL,
  synthetic boolean NOT NULL DEFAULT false,
  scope jsonb NOT NULL,
  trigger jsonb NOT NULL,            -- structured-condition (no expression language)
  decision text NOT NULL,
  message_template text,
  source_requirement jsonb,
  review jsonb
);

CREATE TABLE traces (
  id text PRIMARY KEY,
  trace_id text NOT NULL,
  subject_id text NOT NULL,
  facts jsonb NOT NULL,
  evidence jsonb NOT NULL,
  domains jsonb NOT NULL,
  reasoning_provider text NOT NULL,
  reasoning_result text,
  safety_decision text,
  recommendation_id text,
  intervention_id text,
  created_at timestamptz NOT NULL
);
```

## Data-quality rules enforced by HealthDataService

- Numeric values carry a unit or an explicit `unitUnknown` flag — units are never invented (DQ-001).
- Absent `effectiveAt` stays absent — ingestion time is never presented as observation time (DQ-003).
- Conflicting observations on the same day are all preserved with provenance; the conflict is
  surfaced as a data-quality signal (DQ-002).
- Amend/revoke append provenance and preserve the previous version byte-for-byte.
