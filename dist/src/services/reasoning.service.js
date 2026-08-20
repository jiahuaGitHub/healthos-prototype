import { newId } from "../domain/ids.js";
export class ReasoningServiceImpl {
    provider;
    store;
    bus;
    constructor(provider, store, bus) {
        this.provider = provider;
        this.store = store;
        this.bus = bus;
    }
    /** Swap the provider at runtime (Proof B: same consumer, different provider). */
    setProvider(provider) {
        this.provider = provider;
    }
    getProviderName() {
        return this.provider.providerName;
    }
    async analyze(input) {
        await this.bus.publish({
            eventId: newId("evt"),
            eventType: "reasoning.requested",
            schemaVersion: 1,
            occurredAt: new Date().toISOString(),
            traceId: input.traceId,
            subjectId: input.patientSnapshot.subjectId,
            producer: "reasoning-service",
            durability: "transient-runtime",
            payload: { purpose: input.purpose, domains: input.domainContext.map((d) => d.domainId) },
        });
        const result = await this.provider.analyze(input);
        // Structured assessment persisted as inference — never as a Health Fact (P2, AC-D02).
        const assessment = {
            id: newId("assessment"),
            kind: input.purpose,
            subjectId: input.patientSnapshot.subjectId,
            summary: result.summary,
            findings: result.findings,
            sourceType: "ai",
            provider: result.provider,
            evidenceRefs: result.evidenceRefs,
            factRefs: input.patientSnapshot.facts.map((f) => f.id),
            uncertainty: result.uncertainty.map((u) => u.text),
            missingInformation: result.missingInformation,
            createdAt: new Date().toISOString(),
            traceId: input.traceId,
            status: "final",
            version: 1,
        };
        await this.store.save("assessments", assessment);
        await this.bus.publish({
            eventId: newId("evt"),
            eventType: "reasoning.completed",
            schemaVersion: 1,
            occurredAt: new Date().toISOString(),
            traceId: input.traceId,
            subjectId: input.patientSnapshot.subjectId,
            producer: "reasoning-service",
            durability: "transient-runtime",
            payload: { assessmentId: assessment.id, draftCount: result.draftRecommendations.length },
        });
        return result;
    }
}
//# sourceMappingURL=reasoning.service.js.map