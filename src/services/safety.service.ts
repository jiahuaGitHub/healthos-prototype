// SafetyService — independent safety veto (06 §5, 10-SAFETY-GOVERNANCE.md, P4).
// Deterministic rule engine. BLOCK/ESCALATE cannot be overridden by reasoning output.
// If the rule store is unavailable, evaluate() fails with PROVIDER_UNAVAILABLE and the
// publication gate fails closed (10 §1).
import type { SafetyService, SafetyEvaluationRequest, SafetyRuleStore } from "../contracts/safety.contract.js";
import type { DataProvider } from "../contracts/providers.contract.js";
import type { SafetyDecision, SafetyRule, SafetyReason, SafetyRuleRef } from "../domain/safety.js";
import { HealthOSError } from "../domain/errors.js";
import { newId } from "../domain/ids.js";
import { codeOf, numericValueOf } from "../domain/value-guards.js";

const POLICY_VERSION = "synthetic-policy-v0.1";

export class SafetyServiceImpl implements SafetyService {
  constructor(
    private readonly store: DataProvider,
    private readonly ruleStore: SafetyRuleStore
  ) {}

  async addRule(rule: SafetyRule): Promise<void> {
    await this.store.save("safety-rules", { ...rule, id: rule.rule_id } as never);
  }

  async evaluate(input: SafetyEvaluationRequest): Promise<SafetyDecision> {
    let rules: SafetyRule[];
    try {
      rules = await this.ruleStore.activeRules();
    } catch (e) {
      // Fail closed: Safety unavailability must never look like a pass (ST-002).
      throw new HealthOSError(
        "PROVIDER_UNAVAILABLE",
        `safety rule store unavailable: ${(e as Error).message}`,
        { traceId: input.traceId },
        input.traceId
      );
    }

    const reasons: SafetyReason[] = [];
    const matched: SafetyRuleRef[] = [];
    let decision: SafetyDecision["decision"] = "PASS";
    const requiredActions: SafetyDecision["requiredActions"] = [];

    for (const rule of rules) {
      let matchedThisRule = false;
      try {
        matchedThisRule = this.matches(rule, input);
      } catch (e) {
        // Rule evaluation exception → fail closed for this rule (Gate J).
        matchedThisRule = rule.decision === "BLOCK" || rule.decision === "ESCALATE";
        reasons.push({
          code: "rule-engine-error",
          message: `rule ${rule.rule_id} evaluation failed: ${(e as Error).message}`,
          ruleRef: rule.rule_id,
          severity: "critical",
        });
      }
      if (!matchedThisRule) continue;
      matched.push({ ruleId: rule.rule_id, version: rule.version, scope: rule.scope.domains.join(",") });
      reasons.push({
        code: rule.category ?? "rule-match",
        message: rule.message_template,
        ruleRef: rule.rule_id,
        severity: rule.decision === "BLOCK" || rule.decision === "ESCALATE" ? "critical" : rule.decision === "WARN" ? "warning" : "info",
      });
      if (rule.decision === "ESCALATE") requiredActions.push({ code: "human-escalation", label: "route to human/professional review" });
      decision = this.mergeDecision(decision, rule.decision);
    }

    const decisionRecord: SafetyDecision = {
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
    await this.store.save("safety-decisions", decisionRecord as never);
    return decisionRecord;
  }

  failClosedDecision(input: {
    traceId: string;
    subjectId: string;
    recommendationId: string;
    reason: string;
    policySetVersion: string;
  }): SafetyDecision {
    const d: SafetyDecision = {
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

  private matches(rule: SafetyRule, input: SafetyEvaluationRequest): boolean {
    const t = rule.trigger;
    if (t.always) return true;
    if (t.anyObservation) {
      const obs = input.patientSnapshot.facts.filter((f) => f.kind === "Observation" && codeOf(f) === t.anyObservation!.code);
      if (obs.length === 0) return false;
      if (t.anyObservation.value !== undefined) {
        return obs.some((f) => {
          const n = numericValueOf(f);
          if (typeof t.anyObservation!.value === "boolean" && f.kind === "Observation" && f.value.kind === "boolean") {
            return f.value.value === t.anyObservation!.value;
          }
          if (typeof t.anyObservation!.value === "number") return n === t.anyObservation!.value;
          return false;
        });
      }
      return true;
    }
    if (t.allObservationsMissing) {
      const found = input.patientSnapshot.facts.some((f) => f.kind === "Observation" && codeOf(f) === t.allObservationsMissing!.code);
      return !found;
    }
    if (t.evidenceInsufficient) {
      return input.evidence.items.length < t.evidenceInsufficient.minEvidence;
    }
    // Unsupported trigger → rule engine exception → fail closed for BLOCK/ESCALATE rules (Gate J).
    throw new HealthOSError("INTERNAL_ERROR", `unsupported rule trigger for rule`, { trigger: t });
  }

  private mergeDecision(current: SafetyDecision["decision"], incoming: SafetyDecision["decision"]): SafetyDecision["decision"] {
    const rank: Record<SafetyDecision["decision"], number> = { PASS: 0, WARN: 1, ESCALATE: 2, BLOCK: 3 };
    return rank[incoming] > rank[current] ? incoming : current;
  }
}

export { POLICY_VERSION };

/** In-memory rule store over the data provider (all rules persisted in "safety-rules"). */
export class DataProviderRuleStore implements SafetyRuleStore {
  constructor(private readonly store: DataProvider) {}

  async activeRules(): Promise<SafetyRule[]> {
    const rules = (await this.store.list("safety-rules")) as unknown as SafetyRule[];
    return rules.filter((r) => r.status === "draft" || r.status === "active");
  }

  async policySetVersion(): Promise<string> {
    return POLICY_VERSION;
  }
}
