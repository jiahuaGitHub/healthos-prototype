// HealthOS Core domain entities — Health Facts partition (07-DATA-MODEL.md §2–§9, §19).
// FHIR-informed, deliberately lightweight, and free of any DeepSeek Harness dependency (P7).

export interface EntityMeta {
  id: string;
  subjectId?: string;
  createdAt: string;
  updatedAt: string;
  status: string;
  provenance: ProvenanceRef[];
  version: number;
  traceId?: string;
}

export interface CodedConcept {
  code: string;
  system?: string;
  display?: string;
}

export interface TextReference {
  text: string;
}

/** Quantity with explicit unit; unit must be present or explicitly marked unknown. */
export interface Quantity {
  kind: "quantity";
  value: number;
  unit?: string;
  unitUnknown?: boolean;
}

export interface CodeValue {
  kind: "code";
  code: string;
  system?: string;
}

export interface TextValue {
  kind: "text";
  text: string;
}

export interface BooleanValue {
  kind: "boolean";
  value: boolean;
}

export type ObservedValue = Quantity | CodeValue | TextValue | BooleanValue;

export interface TimeRange {
  start?: string;
  end?: string;
}

export type DataSourceType = "user" | "clinician" | "device" | "import" | "synthetic";

export interface DataSource {
  type: DataSourceType;
  ref?: string;
}

export interface ProvenanceRef {
  id: string;
  actorType: "user" | "clinician" | "device" | "import" | "ai" | "system";
  actorRef?: string;
  sourceRef?: string;
  method?: string;
  recordedAt: string;
}

export type ObservationStatus = "registered" | "preliminary" | "final" | "amended" | "entered-in-error";

/** A recorded measurement/observation. AI must never write to this (P2). */
export interface Observation extends EntityMeta {
  kind: "Observation";
  subjectId: string;
  code: CodedConcept;
  value: ObservedValue;
  /** Actual observation time. Absent means unknown — never filled with ingestion time (DQ-003). */
  effectiveAt?: string;
  effectivePeriod?: TimeRange;
  status: ObservationStatus;
  source: DataSource;
}

export type ConditionVerificationStatus = "unconfirmed" | "provisional" | "confirmed" | "refuted" | "unknown";

export interface Condition extends EntityMeta {
  kind: "Condition";
  subjectId: string;
  code: CodedConcept;
  clinicalStatus?: string;
  verificationStatus: ConditionVerificationStatus;
  onsetAt?: string;
  recordedAt: string;
  source: DataSource;
}

export interface Symptom extends EntityMeta {
  kind: "Symptom";
  subjectId: string;
  code: CodedConcept;
  severity?: number;
  scale?: string;
  startedAt?: string;
  endedAt?: string;
  notes?: string;
  source: DataSource;
}

/** Semantics of FHIR MedicationStatement: "user reports taking / having taken", not a prescription order. */
export interface MedicationRecord extends EntityMeta {
  kind: "MedicationRecord";
  subjectId: string;
  medication: CodedConcept | TextReference;
  status: "active" | "completed" | "stopped" | "unknown";
  effectivePeriod?: TimeRange;
  dosageText?: string;
  source: DataSource;
}

export interface AllergyRecord extends EntityMeta {
  kind: "AllergyRecord";
  subjectId: string;
  substance: CodedConcept | TextReference;
  reaction?: string[];
  severity?: string;
  source: DataSource;
}

export interface DietItem {
  text?: string;
  code?: CodedConcept;
  amountText?: string;
}

export interface DietRecord extends EntityMeta {
  kind: "DietRecord";
  subjectId: string;
  occurredAt?: string;
  items: DietItem[];
  notes?: string;
  source: DataSource;
}

export interface ActivityRecord extends EntityMeta {
  kind: "ActivityRecord";
  subjectId: string;
  occurredAt?: string;
  activity: CodedConcept | TextReference;
  durationMinutes?: number;
  source: DataSource;
}

export interface SleepRecord extends EntityMeta {
  kind: "SleepRecord";
  subjectId: string;
  startAt?: string;
  endAt?: string;
  durationMinutes?: number;
  qualityScore?: number;
  source: DataSource;
}

export interface Person extends EntityMeta {
  kind: "Person";
  id: string;
  subjectId: string;
  displayName?: string;
  birthDate?: string;
  sexAtBirth?: "female" | "male" | "intersex" | "unknown";
  locale?: string;
  timezone?: string;
}

export type HealthFact =
  | Observation
  | Condition
  | Symptom
  | MedicationRecord
  | AllergyRecord
  | DietRecord
  | ActivityRecord
  | SleepRecord;
