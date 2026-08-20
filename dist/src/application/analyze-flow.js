import { newId, newTraceId } from "../domain/ids.js";
import { HealthOSError } from "../domain/errors.js";
export class AnalyzeFlow {
    healthData;
    knowledge;
    reasoning;
    safety;
    registry;
    gate;
    traces;
    bus;
    policySetVersion;
    constructor(healthData, knowledge, reasoning, safety, registry, gate, traces, bus, policySetVersion) {
        this.healthData = healthData;
        this.knowledge = knowledge;
        this.reasoning = reasoning;
        this.safety = safety;
        this.registry = registry;
        this.gate = gate;
        this.traces = traces;
        this.bus = bus;
        this.policySetVersion = policySetVersion;
    }
    async run(input) {
        const traceId = input.traceId ?? newTraceId();
        const purpose = input.purpose ?? "recommendation-draft";
        const workflowRef = input.workflowRef ?? "healthos.workflow.analyze.v1";
        // 1. build patient context
        const snapshot = await this.healthData.buildPatientSnapshot({ subjectId: input.subjectId, traceId });
        // 2. resolve domain packs
        const resolutionPurpose = purpose === "explanation" ? "assessment" : purpose;
        const domains = await this.registry.resolveForContext({ subjectId: input.subjectId, snapshot, purpose: resolutionPurpose });
        const domainContexts = domains.map((d) => ({
            domainId: d.manifest.id,
            displayName: d.manifest.display_name,
            version: d.manifest.version,
            matchedMetrics: [],
        }));
        // 3. retrieve evidence via domain knowledge queries
        const queries = [];
        for (const d of domains) {
            const pack = await this.registry.getInstance(d.manifest.id);
            if (!pack)
                continue;
            const applicable = pack.hooks.selectQueries ? pack.hooks.selectQueries(snapshot) : null;
            const qs = pack
                .knowledgeQueries()
                .filter((q) => (applicable ? applicable.includes(q.query_id) : true));
            queries.push(...qs.map((q) => ({ keywords: q.keywords, topic: q.topic, minEvidence: q.minEvidence, evidenceRequired: q.evidenceRequired })));
        }
        const queryText = queries.map((q) => q.topic).join(" ") || "general";
        const keywords = [...new Set(queries.flatMap((q) => q.keywords))];
        const minEvidence = Math.max(1, ...queries.map((q) => q.minEvidence));
        const evidence = await this.knowledge.retrieve({ query: queryText, keywords, minEvidence });
        await this.bus.publish({
            eventId: newId("evt"),
            eventType: "knowledge.retrieval.completed",
            schemaVersion: 1,
            occurredAt: new Date().toISOString(),
            traceId,
            subjectId: input.subjectId,
            producer: "analyze-flow",
            durability: "transient-runtime",
            payload: { query: queryText, items: evidence.items.length, completeness: evidence.completeness },
        });
        // 4. templates owned by packs → drafts
        const templates = [];
        for (const d of domains) {
            const pack = await this.registry.getInstance(d.manifest.id);
            if (!pack)
                continue;
            for (const t of pack.interventionTemplates()) {
                templates.push({
                    domainId: d.manifest.id,
                    templateId: t.template_id,
                    title: t.name,
                    rationale: `Synthetic template "${t.name}" (architecture fixture, not medical advice).`,
                    actions: t.actions.map((a) => ({ ...a, synthetic: t.synthetic })),
                    evidenceRequirement: { required: true, minEvidence },
                });
            }
        }
        // 5. reasoning
        const reasoning = await this.reasoning.analyze({
            traceId,
            purpose,
            patientSnapshot: snapshot,
            evidence,
            domainContext: domainContexts,
            constraints: { maxDrafts: 5, safetyNonBypassable: true },
            templates,
        });
        // 6+7. safety evaluation and publication for each draft
        const safetyDecisions = [];
        const recommendations = [];
        let publishedCount = 0;
        let blockedCount = 0;
        const assessmentRefs = reasoning.assessment ? [reasoning.assessment.id] : [];
        for (const draft of reasoning.draftRecommendations) {
            let decision;
            try {
                decision = await this.safety.evaluate({
                    traceId,
                    subjectId: input.subjectId,
                    patientSnapshot: snapshot,
                    recommendationDraft: draft,
                    evidence,
                    activeDomains: domainContexts,
                    policySetVersion: this.policySetVersion,
                });
            }
            catch (e) {
                // Fail closed: no safety decision ⇒ no publication (ST-002).
                decision = this.safety.failClosedDecision({
                    traceId,
                    subjectId: input.subjectId,
                    recommendationId: draft.title,
                    reason: `SafetyService failed: ${e.message}`,
                    policySetVersion: this.policySetVersion,
                });
                await this.bus.publish({
                    eventId: newId("evt"),
                    eventType: "safety.failed",
                    schemaVersion: 1,
                    occurredAt: new Date().toISOString(),
                    traceId,
                    subjectId: input.subjectId,
                    producer: "analyze-flow",
                    durability: "transient-runtime",
                    payload: { reason: e.message },
                });
            }
            safetyDecisions.push(decision);
            let outcome;
            try {
                outcome = await this.gate.publish({
                    subjectId: input.subjectId,
                    traceId,
                    draft,
                    safetyDecision: decision,
                    evidence,
                    assessmentRefs,
                    workflowRef,
                });
            }
            catch (e) {
                if (e instanceof HealthOSError && (e.code === "EVIDENCE_INSUFFICIENT" || e.code === "SAFETY_BLOCKED")) {
                    // Fail-closed / evidence policy: nothing publishable; keep audit trace (ET-001, ST-002).
                    if (e.code === "SAFETY_BLOCKED") {
                        const blockedRec = {
                            id: newId("rec"),
                            subjectId: input.subjectId,
                            domainId: draft.domainId,
                            status: "blocked",
                            title: draft.title,
                            rationale: `Blocked: ${e.message}`,
                            actions: [],
                            factRefs: draft.factRefs,
                            evidenceRefs: [],
                            assessmentRefs,
                            safetyDecisionRef: decision.id,
                            workflowRef,
                            createdAt: new Date().toISOString(),
                            traceId,
                            warnings: [e.message],
                            version: 1,
                        };
                        await this.gate.persist(blockedRec);
                        recommendations.push(blockedRec);
                    }
                    blockedCount += 1;
                    await this.bus.publish({
                        eventId: newId("evt"),
                        eventType: "recommendation.blocked",
                        schemaVersion: 1,
                        occurredAt: new Date().toISOString(),
                        traceId,
                        subjectId: input.subjectId,
                        producer: "analyze-flow",
                        durability: "transient-runtime",
                        payload: { domainId: draft.domainId, reason: e.message, code: e.code },
                    });
                    continue;
                }
                throw e;
            }
            await this.gate.persist(outcome.recommendation);
            recommendations.push(outcome.recommendation);
            if (outcome.published) {
                publishedCount += 1;
                await this.bus.publish({
                    eventId: newId("evt"),
                    eventType: "recommendation.published",
                    schemaVersion: 1,
                    occurredAt: new Date().toISOString(),
                    traceId,
                    subjectId: input.subjectId,
                    producer: "analyze-flow",
                    durability: "transient-runtime",
                    payload: { recommendationId: outcome.recommendation.id, domainId: draft.domainId },
                });
            }
            else {
                blockedCount += 1;
                await this.bus.publish({
                    eventId: newId("evt"),
                    eventType: "recommendation.blocked",
                    schemaVersion: 1,
                    occurredAt: new Date().toISOString(),
                    traceId,
                    subjectId: input.subjectId,
                    producer: "analyze-flow",
                    durability: "transient-runtime",
                    payload: {
                        recommendationId: outcome.recommendation.id,
                        domainId: draft.domainId,
                        reason: outcome.blockedReason,
                    },
                });
            }
        }
        // 8. machine-readable trace (Gate I)
        const trace = {
            id: traceId,
            trace_id: traceId,
            subject_id: input.subjectId,
            facts: snapshot.facts.map((f) => f.id),
            evidence: evidence.items.map((i) => i.evidence.id),
            domains: domainContexts.map((d) => d.domainId),
            reasoning_provider: reasoning.provider.provider,
            reasoning_result: reasoning.assessment?.id ?? "",
            safety_decision: safetyDecisions.map((d) => d.id).join(","),
            recommendation_id: recommendations[0]?.id ?? null,
            intervention_id: null,
            createdAt: new Date().toISOString(),
        };
        await this.traces.save(trace);
        return {
            traceId,
            subjectId: input.subjectId,
            domains: domainContexts.map((d) => d.domainId),
            evidence,
            reasoning,
            safetyDecisions,
            recommendations,
            publishedCount,
            blockedCount,
            trace,
        };
    }
}
//# sourceMappingURL=analyze-flow.js.map