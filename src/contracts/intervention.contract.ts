// InterventionService contract (06-SERVICE-CONTRACTS.md §6).
import type {
  ExecutionRecord,
  Goal,
  InterventionPlan,
  Outcome,
  InterventionReview,
  ReviewSchedule,
  InterventionAction,
} from "../domain/intervention.js";
import type { Recommendation } from "../domain/recommendation.js";

export interface CreateInterventionPlanInput {
  subjectId: string;
  traceId: string;
  recommendation: Recommendation;
  goals?: Goal[];
  actions?: InterventionAction[];
  reviewSchedule?: ReviewSchedule;
}

export interface InterventionPlanId {
  id: string;
}

export interface InterventionInstance {
  plan: InterventionPlan;
  events: string[];
}

export interface RecordExecutionInput {
  subjectId: string;
  interventionPlanId: string;
  actionId: string;
  traceId?: string;
  occurredAt?: string;
  status: ExecutionRecord["status"];
  notes?: string;
}

export interface OutcomeRef {
  id: string;
}

export interface RecordOutcomeInput {
  subjectId: string;
  interventionPlanId?: string;
  traceId: string;
  observationRefs: string[];
  summary?: string;
}

export interface InterventionReviewRequest {
  subjectId: string;
  interventionPlanId: string;
  traceId: string;
}

export interface InterventionService {
  createPlan(input: CreateInterventionPlanInput): Promise<InterventionPlan>;
  startPlan(id: string, traceId: string): Promise<InterventionInstance>;
  recordExecution(input: RecordExecutionInput): Promise<ExecutionRecord>;
  recordOutcome(input: RecordOutcomeInput): Promise<OutcomeRef>;
  review(input: InterventionReviewRequest): Promise<InterventionReview>;
  getPlan(id: string): Promise<InterventionPlan | null>;
}
