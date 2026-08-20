export function isQuantity(value) {
    return value.kind === "quantity";
}
export function numericValueOf(fact) {
    if (fact.kind === "Observation" && isQuantity(fact.value))
        return fact.value.value;
    if (fact.kind === "Observation" && fact.value.kind === "boolean")
        return fact.value.value ? 1 : 0;
    if (fact.kind === "Symptom" && typeof fact.severity === "number")
        return fact.severity;
    return null;
}
export function codeOf(fact) {
    return fact.code?.code ?? "";
}
//# sourceMappingURL=value-guards.js.map