// Workflows 2 & 3 — Start Intervention, Record Outcome & Re-evaluate (08 §7–§8).
import type { InterventionService } from "../contracts/intervention.contract.js";
import type { HealthDataService } from "../contracts/health-data.contract.js";
import type { DataProvider, EventBus } from "../contracts/providers.contract.js";
import type { Recommendation } from "../domain/recommendation.js";
import type { Outcome, InterventionReview } from "../domain/intervention.js";
import { goalFromTemplate } from "../services/intervention.service.js";
import { HealthOSError } from "../domain/errors.js";
import { newTraceId } from "../domain/ids.js";
import { TraceRepository } from "./trace-repository.js";

export class InterventionFlow {
  constructor(
    private readonly intervention: InterventionService,
    private readonly healthData: HealthDataService,
    private readonly store: DataProvider,
    private readonly bus: EventBus,
    private readonly traces: TraceRepository
  ) {}

  async createPlanFromRecommendation(input: { subjectId: string; recommendationId: string; traceId?: string }) {
    const traceId = input.traceId ?? newTraceId();
    const rec = await this.store.get<Recommendation>("recommendations", input.recommendationId);
    if (!rec) throw new HealthOSError("NOT_FOUND", `recommendation ${input.recommendationId} not found`);
    const goals = rec.actions.map((a) =>
      goalFromTemplate(input.subjectId, { code: `goal.${a.actionId}`, description: `Track: ${a.title}` })
    );
    const plan = await this.intervention.createPlan({
      subjectId: input.subjectId,
      traceId,
      recommendation: rec,
      goals,
      reviewSchedule: { cadence: "weekly" },
    });
    return { plan, traceId };
  }

  async startPlan(input: { subjectId: string; planId: string; traceId?: string }) {
    const traceId = input.traceId ?? newTraceId();
    const started = await this.intervention.startPlan(input.planId, traceId);
    // Update trace with intervention id for end-to-end traceability (Gate I).
    const trace = await this.traces.get(traceId);
    if (trace) {
      trace.intervention_id = started.plan.id;
      await this.traces.save(trace);
    }
    return started;
  }

  async recordExecution(input: { subjectId: string; planId: string; actionId: string; status: "done" | "partial" | "skipped"; notes?: string; traceId?: string }) {
    return this.intervention.recordExecution({
      subjectId: input.subjectId,
      interventionPlanId: input.planId,
      actionId: input.actionId,
      status: input.status,
      notes: input.notes,
      traceId: input.traceId ?? newTraceId(),
    });
  }

  /**
   * Record new observations + an Outcome. Persisting the Outcome emits health.outcome.recorded,
   * which the runtime subscribes to in order to trigger re-evaluation (AC-H02) — no direct
   * import of the reasoning provider in this service.
   */
  async recordOutcomeWithObservations(input: {
    subjectId: string;
    planId?: string;
    traceId?: string;
    observations: import("../domain/types.js").HealthFact[];
    summary?: string;
  }): Promise<{ outcome: Outcome; observationRefs: string[] }> {
    const traceId = input.traceId ?? newTraceId();
    const refs: string[] = [];
    for (const fact of input.observations) {
      const ref = await this.healthData.recordFact({ subjectId: input.subjectId, traceId, fact });
      refs.push(ref.id);
    }
    const outcomeRef = await this.intervention.recordOutcome({
      subjectId: input.subjectId,
      interventionPlanId: input.planId,
      traceId,
      observationRefs: refs,
      summary: input.summary,
    });
    const outcome = await this.store.get<Outcome>("outcomes", outcomeRef.id);
    return { outcome: outcome!, observationRefs: refs };
  }

  async review(input: { subjectId: string; planId: string; traceId?: string }): Promise<InterventionReview> {
    return this.intervention.review({
      subjectId: input.subjectId,
      interventionPlanId: input.planId,
      traceId: input.traceId ?? newTraceId(),
    });
  }
}
