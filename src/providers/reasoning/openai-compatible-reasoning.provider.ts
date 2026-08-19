// OpenAICompatibleReasoningProvider — real LLM adapter (mandatory "one real provider adapter").
// Implements the SAME ReasoningProvider contract as FakeReasoningProvider (Proof B).
// Live integration is NOT RUN in Round 1 (no network, no API key — see HARNESS-BASELINE.md).
// Not imported by any keyless test.
import type { ReasoningProvider } from "../../contracts/providers.contract.js";
import type { ReasoningRequest, ReasoningResult } from "../../contracts/reasoning.contract.js";
import { HealthOSError } from "../../domain/errors.js";

export interface OpenAICompatibleConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  timeoutMs?: number;
}

export class OpenAICompatibleReasoningProvider implements ReasoningProvider {
  readonly providerName = "openai-compatible";
  readonly model: string;

  constructor(private readonly config: OpenAICompatibleConfig) {
    this.model = config.model;
  }

  async analyze(input: ReasoningRequest): Promise<ReasoningResult> {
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
              content:
                "You are a structured reasoning engine for HealthOS. Return strict JSON matching the ReasoningResult shape. " +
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
      const body = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
      const content = body.choices?.[0]?.message?.content;
      if (!content) throw new HealthOSError("PROVIDER_UNAVAILABLE", "LLM provider returned empty content");
      const parsed = JSON.parse(content) as Partial<ReasoningResult>;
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
    } catch (e) {
      if (e instanceof HealthOSError) throw e;
      if (e instanceof Error && e.name === "AbortError") {
        throw new HealthOSError("PROVIDER_UNAVAILABLE", "reasoning provider timed out", { provider: this.providerName });
      }
      throw new HealthOSError("PROVIDER_UNAVAILABLE", `reasoning provider error: ${(e as Error).message}`, {
        provider: this.providerName,
      });
    } finally {
      clearTimeout(timer);
    }
  }
}
