// HealthOS contract error model (06-SERVICE-CONTRACTS.md §9).
// Errors are structured and classifiable; they must never be converted into
// "normal-looking" medical advice.
export class HealthOSError extends Error {
    code;
    details;
    traceId;
    constructor(code, message, details = {}, traceId) {
        super(message);
        this.name = "HealthOSError";
        this.code = code;
        this.details = details;
        this.traceId = traceId;
    }
}
export function isHealthOSError(e) {
    return e instanceof HealthOSError;
}
//# sourceMappingURL=errors.js.map