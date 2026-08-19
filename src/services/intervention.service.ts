// InterventionService — turns Safety-approved recommendations into executable plans (06 §6).
// Enforces: no plan without a valid SafetyDecision; Outcome is a new record, never an overwrite.
import type { InterventionService, CreateInterventionPlanInput, InterventionInstance, RecordExecutionInput, OutcomeRef, RecordOutcomeInput, InterventionReviewRequest } from "../contracts/intervention.contract.js";
import type { DataProvider, EventBus } from "../contracts/providers.contract.js";
import type { InterventionPlan, ExecutionRecord, Outcome, InterventionReview, Goal, InterventionAction } from "../domain/intervention.js";
import type { SafetyDecision } from "../domain/safety.js";
import { HealthOSError } from "../domain/errors.js";
import { newId } from "../domain/ids.js";
import { isQuantity } from "../domain/value-guards.js";

export class InterventionServiceImpl implements InterventionService {
  constructor(
    private readonly store: DataProvider,
    private readonly bus: EventBus
  ) {}

  async createPlan(input: CreateInterventionPlanInput): Promise<InterventionPlan> {
    const rec = input.recommendation;
    if (rec.status !== "published" && rec.status !== "published-with-warning") {
      throw new HealthOSError("SAFETY_BLOCKED", `recommendation ${rec.id} is ${rec.status}; only published recommendations can become plans`, {
        recommendationId: rec.id,
        status: rec.status,
      });
    }
    const decision = await this.store.get<SafetyDecision>("safety-decisions", rec.safetyDecisionRef ?? "");
    if (!decision) {
      throw new HealthOSError("SAFETY_BLOCKED", `no SafetyDecision found for recommendation ${rec.id}`, { recommendationId: rec.id });
    }
    if (decision.decision !== "PASS" && decision.decision !== "WARN") {
      throw new HealthOSError("SAFETY_BLOCKED", `SafetyDecision ${decision.id} is ${decision.decision}; plan creation refused`, {
        decision: decision.decision,
      });
    }

    const actions: InterventionAction[] =
      input.actions ??
      rec.actions.map((a) => ({
        actionId: a.actionId,
        kind: a.kind,
        title: a.title,
        description: a.description,
        synthetic: a.synthetic,
        templateRef: a.templateRef,
      }));

    const plan: InterventionPlan = {
      id: newId("plan"),
      subjectId: input.subjectId,
      recommendationId: rec.id,
      goalRefs: (input.goals ?? []).map((g) => g.id),
      status: "draft",
      actions,
      reviewSchedule: input.reviewSchedule,
      safetyDecisionRef: decision.id,
      createdAt: new Date().toISOString(),
      traceId: input.traceId,
      version: 1,
    };
    for (const goal of input.goals ?? []) {
      await this.store.save("goals", goal as never);
    }
    await this.store.save("intervention-plans", plan as never);
    return plan;
  }

  async startPlan(id: string, traceId: string): Promise<InterventionInstance> {
    const plan = await this.getPlan(id);
    if (!plan) throw new HealthOSError("NOT_FOUND", `plan ${id} not found`);
    const started: InterventionPlan = { ...plan, status: "active" };
    await this.store.save("intervention-plans", started as never);
    await this.bus.publish({
      eventId: newId("evt"),
      eventType: "intervention.started",
      schemaVersion: 1,
      occurredAt: new Date().toISOString(),
      traceId,
      subjectId: plan.subjectId,
      producer: "intervention-service",
      durability: "durable-domain",
      payload: { interventionPlanId: started.id, recommendationId: plan.recommendationId },
    });
    return { plan: started, events: ["intervention.started"] };
  }

  async recordExecution(input: RecordExecutionInput): Promise<ExecutionRecord> {
    const plan = await this.getPlan(input.interventionPlanId);
    if (!plan) throw new HealthOSError("NOT_FOUND", `plan ${input.interventionPlanId} not found`);
    const record: ExecutionRecord = {
      id: newId("exec"),
      interventionPlanId: input.interventionPlanId,
      actionId: input.actionId,
      occurredAt: input.occurredAt ?? new Date().toISOString(),
      status: input.status,
      notes: input.notes,
      traceId: input.traceId,
    };
    await this.store.save("execution-records", record as never);
    await this.bus.publish({
      eventId: newId("evt"),
      eventType: "intervention.execution.recorded",
      schemaVersion: 1,
      occurredAt: new Date().toISOString(),
      traceId: input.traceId ?? newId("trace"),
      subjectId: input.subjectId,
      producer: "intervention-service",
      durability: "durable-domain",
      payload: { executionRecordId: record.id, interventionPlanId: record.interventionPlanId, actionId: record.actionId },
    });
    return record;
  }

  async recordOutcome(input: RecordOutcomeInput): Promise<OutcomeRef> {
    const outcome: Outcome = {
      id: newId("outcome"),
      subjectId: input.subjectId,
      interventionPlanId: input.interventionPlanId,
      observationRefs: input.observationRefs,
      summary: input.summary,
      recordedAt: new Date().toISOString(),
      traceId: input.traceId,
    };
    await this.store.save("outcomes", outcome as never);
    // Durable event → re-evaluation workflow (AC-H02: no import of the reasoning provider here).
    await this.bus.publish({
      eventId: newId("evt"),
      eventType: "health.outcome.recorded",
      schemaVersion: 1,
      occurredAt: new Date().toISOString(),
      traceId: input.traceId,
      subjectId: input.subjectId,
      producer: "intervention-service",
      durability: "durable-domain",
      payload: { outcomeId: outcome.id, interventionPlanId: input.interventionPlanId, observationRefs: input.observationRefs },
    });
    return { id: outcome.id };
  }

  async review(input: InterventionReviewRequest): Promise<InterventionReview> {
    const plan = await this.getPlan(input.interventionPlanId);
    if (!plan) throw new HealthOSError("NOT_FOUND", `plan ${input.interventionPlanId} not found`);
    const observations = await this.store.query<import("../domain/types.js").Observation>("observations", (r) => r.subjectId === input.subjectId);
    const before = observations.filter((o) => (o.effectiveAt ?? o.createdAt) <= plan.createdAt);
    const after = observations.filter((o) => (o.effectiveAt ?? o.createdAt) > plan.createdAt);
    const delta: unknown[] = [];
    for (const o of after) {
      const prev = before.find((p) => p.code.code === o.code.code);
      if (prev && isQuantity(prev.value) && isQuantity(o.value)) {
        delta.push({ code: o.code.code, from: prev.value.value, to: o.value.value, unit: o.value.unit ?? "unknown" });
      }
    }
    return {
      planId: plan.id,
      beforeSnapshot: before.map((o) => ({ id: o.id, code: o.code.code, value: o.value })),
      afterSnapshot: after.map((o) => ({ id: o.id, code: o.code.code, value: o.value })),
      delta,
      assessmentRefs: [],
      recommendationRefs: [plan.recommendationId],
      traceId: input.traceId,
    };
  }

  async getPlan(id: string): Promise<InterventionPlan | null> {
    return this.store.get<InterventionPlan>("intervention-plans", id);
  }
}

export function goalFromTemplate(subjectId: string, template: { code: string; description: string }): Goal {
  return {
    id: newId("goal"),
    subjectId,
    code: template.code,
    description: template.description,
    status: "proposed",
    synthetic: true,
  };
}
