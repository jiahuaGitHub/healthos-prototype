// ForcedTimeoutReasoningProvider — failure fixture (syn-007 / PF-001).
// Simulates an LLM timeout with a structured, classifiable provider error.
import type { ReasoningProvider } from "../../contracts/providers.contract.js";
import type { ReasoningRequest, ReasoningResult } from "../../contracts/reasoning.contract.js";
import { HealthOSError } from "../../domain/errors.js";

export class ForcedTimeoutReasoningProvider implements ReasoningProvider {
  readonly providerName = "forced-timeout-reasoning";
  readonly model = "none";

  async analyze(input: ReasoningRequest): Promise<ReasoningResult> {
    throw new HealthOSError(
      "PROVIDER_UNAVAILABLE",
      "reasoning provider timed out",
      { provider: this.providerName, traceId: input.traceId },
      input.traceId
    );
  }
}
