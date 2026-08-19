// Value guards for domain facts — pure helpers used across core.
import type { HealthFact, ObservedValue } from "./types.js";

export function isQuantity(value: ObservedValue): value is Extract<ObservedValue, { kind: "quantity" }> {
  return value.kind === "quantity";
}

export function numericValueOf(fact: HealthFact): number | null {
  if (fact.kind === "Observation" && isQuantity(fact.value)) return fact.value.value;
  if (fact.kind === "Observation" && fact.value.kind === "boolean") return fact.value.value ? 1 : 0;
  if (fact.kind === "Symptom" && typeof fact.severity === "number") return fact.severity;
  return null;
}

export function codeOf(fact: HealthFact): string {
  return (fact as { code?: { code?: string } }).code?.code ?? "";
}
