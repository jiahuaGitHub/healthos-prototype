// HealthOS id generation. Zero-dependency (Node crypto).
import { randomUUID } from "node:crypto";

export function newId(prefix: string): string {
  return `${prefix}_${randomUUID()}`;
}

export function newTraceId(): string {
  return `trace_${randomUUID()}`;
}
