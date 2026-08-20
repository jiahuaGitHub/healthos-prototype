// Event envelope and event catalogue (08-EVENTS-WORKFLOWS.md §2–§4).
// Durable-domain events carry only controlled references, never full sensitive payloads.
export const DURABLE_EVENTS = [
    "health.observation.recorded",
    "health.condition.recorded",
    "health.medication.recorded",
    "intervention.started",
    "intervention.execution.recorded",
    "health.outcome.recorded",
];
export const TRANSIENT_EVENTS = [
    "reasoning.requested",
    "reasoning.completed",
    "knowledge.retrieval.completed",
    "safety.evaluation.requested",
    "safety.blocked",
    "safety.failed",
    "recommendation.published",
    "recommendation.blocked",
    "reevaluation.triggered",
    "domain.pack.activated",
    "domain.pack.unloaded",
];
export function isDurableEventType(eventType) {
    return DURABLE_EVENTS.includes(eventType);
}
//# sourceMappingURL=events.js.map