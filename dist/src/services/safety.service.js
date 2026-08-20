import { HealthOSError } from "../domain/errors.js";
import { newId } from "../domain/ids.js";
import { codeOf, numericValueOf } from "../domain/value-guards.js";
const POLICY_VERSION = "synthetic-policy-v0.1";
export class SafetyServiceImpl {
    store;
    ruleStore;
    constructor(store, ruleStore) {
        this.store = store;
        this.ruleStore = ruleStore;
    }
    async addRule(rule) {
        await this.store.save("safety-rules", { ...rule, id: rule.rule_id });
    }
    async evaluate(input) {
        let rules;
        try {
            rules = await this.ruleStore.activeRules();
        }
        catch (e) {
            // Fail closed: Safety unavailability must never look like a pass (ST-002).
            throw new HealthOSError("PROVIDER_UNAVAILABLE", `safety rule store unavailable: ${e.message}`, { traceId: input.traceId }, input.traceId);
        }
        const reasons = [];
        const matched = [];
        let decision = "PASS";
        const requiredActions = [];
        for (const rule of rules) {
            let matchedThisRule = false;
            try {
                matchedThisRule = this.matches(rule, input);
            }
            catch (e) {
                // Rule evaluation exception → fail closed for this rule (Gate J).
                matchedThisRule = rule.decision === "BLOCK" || rule.decision === "ESCALATE";
                reasons.push({
                    code: "rule-engine-error",
                    message: `rule ${rule.rule_id} evaluation failed: ${e.message}`,
                    ruleRef: rule.rule_id,
                    severity: "critical",
                });
            }
            if (!matchedThisRule)
                continue;
            matched.push({ ruleId: rule.rule_id, version: rule.version, scope: rule.scope.domains.join(",") });
            reasons.push({
                code: rule.category ?? "rule-match",
                message: rule.message_template,
                ruleRef: rule.rule_id,
                severity: rule.decision === "BLOCK" || rule.decision === "ESCALATE" ? "critical" : rule.decision === "WARN" ? "warning" : "info",
            });
            if (rule.decision === "ESCALATE")
                requiredActions.push({ code: "human-escalation", label: "route to human/professional review" });
            decision = this.mergeDecision(decision, rule.decision);
        }
        const decisionRecord = {
            id: newId("safety"),
            subjectId: input.subjectId,
            recommendationId: input.recommendationDraft.title ?? "draft",
            decision,
            reasons,
            matchedRules: matched,
            requiredActions,
            evidenceRefs: input.evidence.items.map((i) => i.evidence.id),
            evaluatedAt: new Date().toISOString(),
            policySetVersion: input.policySetVersion,
            traceId: input.traceId,
            producedBy: "safety-service",
        };
        await this.store.save("safety-decisions", decisionRecord);
        return decisionRecord;
    }
    failClosedDecision(input) {
        const d = {
            id: newId("safety"),
            subjectId: input.subjectId,
            recommendationId: input.recommendationId,
            decision: "BLOCK",
            reasons: [{ code: "fail-closed", message: input.reason, severity: "critical" }],
            matchedRules: [],
            requiredActions: [{ code: "safety-unavailable", label: "SafetyService unavailable — publication refused" }],
            evidenceRefs: [],
            evaluatedAt: new Date().toISOString(),
            policySetVersion: input.policySetVersion,
            traceId: input.traceId,
            producedBy: "publication-gate-failclosed",
        };
        return d;
    }
    // ---------- rule matching ----------
    matches(rule, input) {
        const t = rule.trigger;
        if (t.always)
            return true;
        if (t.anyObservation) {
            const obs = input.patientSnapshot.facts.filter((f) => f.kind === "Observation" && codeOf(f) === t.anyObservation.code);
            if (obs.length === 0)
                return false;
            if (t.anyObservation.value !== undefined) {
                return obs.some((f) => {
                    const n = numericValueOf(f);
                    if (typeof t.anyObservation.value === "boolean" && f.kind === "Observation" && f.value.kind === "boolean") {
                        return f.value.value === t.anyObservation.value;
                    }
                    if (typeof t.anyObservation.value === "number")
                        return n === t.anyObservation.value;
                    return false;
                });
            }
            return true;
        }
        if (t.allObservationsMissing) {
            const found = input.patientSnapshot.facts.some((f) => f.kind === "Observation" && codeOf(f) === t.allObservationsMissing.code);
            return !found;
        }
        if (t.evidenceInsufficient) {
            return input.evidence.items.length < t.evidenceInsufficient.minEvidence;
        }
        // Unsupported trigger → rule engine exception → fail closed for BLOCK/ESCALATE rules (Gate J).
        throw new HealthOSError("INTERNAL_ERROR", `unsupported rule trigger for rule`, { trigger: t });
    }
    mergeDecision(current, incoming) {
        const rank = { PASS: 0, WARN: 1, ESCALATE: 2, BLOCK: 3 };
        return rank[incoming] > rank[current] ? incoming : current;
    }
}
export { POLICY_VERSION };
/** In-memory rule store over the data provider (all rules persisted in "safety-rules"). */
export class DataProviderRuleStore {
    store;
    constructor(store) {
        this.store = store;
    }
    async activeRules() {
        const rules = (await this.store.list("safety-rules"));
        return rules.filter((r) => r.status === "draft" || r.status === "active");
    }
    async policySetVersion() {
        return POLICY_VERSION;
    }
}
//# sourceMappingURL=safety.service.js.map