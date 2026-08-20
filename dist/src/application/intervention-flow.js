import { goalFromTemplate } from "../services/intervention.service.js";
import { HealthOSError } from "../domain/errors.js";
import { newTraceId } from "../domain/ids.js";
export class InterventionFlow {
    intervention;
    healthData;
    store;
    bus;
    traces;
    constructor(intervention, healthData, store, bus, traces) {
        this.intervention = intervention;
        this.healthData = healthData;
        this.store = store;
        this.bus = bus;
        this.traces = traces;
    }
    async createPlanFromRecommendation(input) {
        const traceId = input.traceId ?? newTraceId();
        const rec = await this.store.get("recommendations", input.recommendationId);
        if (!rec)
            throw new HealthOSError("NOT_FOUND", `recommendation ${input.recommendationId} not found`);
        const goals = rec.actions.map((a) => goalFromTemplate(input.subjectId, { code: `goal.${a.actionId}`, description: `Track: ${a.title}` }));
        const plan = await this.intervention.createPlan({
            subjectId: input.subjectId,
            traceId,
            recommendation: rec,
            goals,
            reviewSchedule: { cadence: "weekly" },
        });
        return { plan, traceId };
    }
    async startPlan(input) {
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
    async recordExecution(input) {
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
    async recordOutcomeWithObservations(input) {
        const traceId = input.traceId ?? newTraceId();
        const refs = [];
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
        const outcome = await this.store.get("outcomes", outcomeRef.id);
        return { outcome: outcome, observationRefs: refs };
    }
    async review(input) {
        return this.intervention.review({
            subjectId: input.subjectId,
            interventionPlanId: input.planId,
            traceId: input.traceId ?? newTraceId(),
        });
    }
}
//# sourceMappingURL=intervention-flow.js.map