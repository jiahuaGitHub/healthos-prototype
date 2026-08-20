import { HealthOSError } from "../../domain/errors.js";
export class OpenAICompatibleReasoningProvider {
    config;
    providerName = "openai-compatible";
    model;
    constructor(config) {
        this.config = config;
        this.model = config.model;
    }
    async analyze(input) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), this.config.timeoutMs ?? 30_000);
        try {
            const response = await fetch(`${this.config.baseUrl.replace(/\/$/, "")}/chat/completions`, {
                method: "POST",
                headers: {
                    "content-type": "application/json",
                    authorization: `Bearer ${this.config.apiKey}`,
                },
                body: JSON.stringify({
                    model: this.config.model,
                    temperature: 0.1,
                    response_format: { type: "json_object" },
                    messages: [
                        {
                            role: "system",
                            content: "You are a structured reasoning engine for HealthOS. Return strict JSON matching the ReasoningResult shape. " +
                                "Never fabricate evidence IDs; only use the evidenceRefs provided. You have no authority to publish recommendations.",
                        },
                        {
                            role: "user",
                            content: JSON.stringify({
                                purpose: input.purpose,
                                patientSnapshot: input.patientSnapshot,
                                evidence: input.evidence,
                                domainContext: input.domainContext,
                                templates: input.templates ?? [],
                            }),
                        },
                    ],
                }),
                signal: controller.signal,
            });
            if (!response.ok) {
                throw new HealthOSError("PROVIDER_UNAVAILABLE", `LLM provider HTTP ${response.status}`, { provider: this.providerName });
            }
            const body = (await response.json());
            const content = body.choices?.[0]?.message?.content;
            if (!content)
                throw new HealthOSError("PROVIDER_UNAVAILABLE", "LLM provider returned empty content");
            const parsed = JSON.parse(content);
            // Structural validation: the provider output must satisfy the contract before use.
            if (!Array.isArray(parsed.draftRecommendations) || !Array.isArray(parsed.findings) || typeof parsed.summary !== "string") {
                throw new HealthOSError("PROVIDER_UNAVAILABLE", "LLM provider returned malformed ReasoningResult");
            }
            return {
                provider: { provider: this.providerName, model: this.config.model },
                summary: parsed.summary,
                findings: parsed.findings ?? [],
                draftRecommendations: parsed.draftRecommendations ?? [],
                evidenceRefs: parsed.evidenceRefs ?? [],
                uncertainty: parsed.uncertainty ?? [],
                missingInformation: parsed.missingInformation ?? [],
                warnings: parsed.warnings ?? [],
            };
        }
        catch (e) {
            if (e instanceof HealthOSError)
                throw e;
            if (e instanceof Error && e.name === "AbortError") {
                throw new HealthOSError("PROVIDER_UNAVAILABLE", "reasoning provider timed out", { provider: this.providerName });
            }
            throw new HealthOSError("PROVIDER_UNAVAILABLE", `reasoning provider error: ${e.message}`, {
                provider: this.providerName,
            });
        }
        finally {
            clearTimeout(timer);
        }
    }
}
//# sourceMappingURL=openai-compatible-reasoning.provider.js.map