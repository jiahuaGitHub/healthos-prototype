// HealthOS id generation. Zero-dependency (Node crypto).
import { randomUUID } from "node:crypto";
export function newId(prefix) {
    return `${prefix}_${randomUUID()}`;
}
export function newTraceId() {
    return `trace_${randomUUID()}`;
}
//# sourceMappingURL=ids.js.map