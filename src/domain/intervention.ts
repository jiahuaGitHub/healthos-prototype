// Intervention partition (07-DATA-MODEL.md §15–§18).

export type GoalStatus = "proposed" | "active" | "completed" | "cancelled";

export interface GoalTarget {
  observationCode?: string;
  direction?: "increase" | "decrease" | "maintain";
  value?: number;
  unit?: string;
  by?: string;
}

export interface Goal {
  id: string;
  subjectId: string;
  code: string;
  description: string;
  status: GoalStatus;
  target?: GoalTarget;
  startAt?: string;
  dueAt?: string;
  synthetic: boolean;
}

export type InterventionPlanStatus = "draft" | "active" | "paused" | "completed" | "cancelled";

export interface InterventionAction {
  actionId: string;
  kind: string;
  title: string;
  description: string;
  synthetic: boolean;
  templateRef?: string;
}

export interface ReviewSchedule {
  cadence: string;
  nextReviewAt?: string;
}

export interface InterventionPlan {
  id: string;
  subjectId: string;
  recommendationId: string;
  goalRefs: string[];
  status: InterventionPlanStatus;
  actions: InterventionAction[];
  reviewSchedule?: ReviewSchedule;
  safetyDecisionRef: string;
  createdAt: string;
  traceId: string;
  version: number;
}

export interface ExecutionRecord {
  id: string;
  interventionPlanId: string;
  actionId: string;
  occurredAt: string;
  status: "done" | "partial" | "skipped";
  notes?: string;
  traceId?: string;
}

export interface Outcome {
  id: string;
  subjectId: string;
  interventionPlanId?: string;
  observationRefs: string[];
  summary?: string;
  recordedAt: string;
  traceId?: string;
}

export interface InterventionReview {
  planId: string;
  beforeSnapshot?: unknown;
  afterSnapshot?: unknown;
  delta: unknown[];
  assessmentRefs: string[];
  recommendationRefs: string[];
  traceId: string;
}
