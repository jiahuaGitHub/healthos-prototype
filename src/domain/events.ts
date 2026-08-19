// Event envelope and event catalogue (08-EVENTS-WORKFLOWS.md §2–§4).
// Durable-domain events carry only controlled references, never full sensitive payloads.

export type EventDurability = "durable-domain" | "transient-runtime";

export interface HealthOSEvent<T = unknown> {
  eventId: string;
  eventType: string;
  schemaVersion: number;
  occurredAt: string;
  traceId: string;
  subjectId?: string;
  producer: string;
  durability: EventDurability;
  payload: T;
}

export const DURABLE_EVENTS = [
  "health.observation.recorded",
  "health.condition.recorded",
  "health.medication.recorded",
  "intervention.started",
  "intervention.execution.recorded",
  "health.outcome.recorded",
] as const;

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
] as const;

export function isDurableEventType(eventType: string): boolean {
  return (DURABLE_EVENTS as readonly string[]).includes(eventType);
}
