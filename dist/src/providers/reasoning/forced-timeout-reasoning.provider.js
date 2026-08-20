import { HealthOSError } from "../../domain/errors.js";
export class ForcedTimeoutReasoningProvider {
    providerName = "forced-timeout-reasoning";
    model = "none";
    async analyze(input) {
        throw new HealthOSError("PROVIDER_UNAVAILABLE", "reasoning provider timed out", { provider: this.providerName, traceId: input.traceId }, input.traceId);
    }
}
//# sourceMappingURL=forced-timeout-reasoning.provider.js.map