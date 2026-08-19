// HealthOS contract error model (06-SERVICE-CONTRACTS.md §9).
// Errors are structured and classifiable; they must never be converted into
// "normal-looking" medical advice.

export type HealthOSErrorCode =
  | "VALIDATION_ERROR"
  | "NOT_FOUND"
  | "CONFLICT"
  | "PROVIDER_UNAVAILABLE"
  | "EVIDENCE_INSUFFICIENT"
  | "SAFETY_BLOCKED"
  | "PERMISSION_DENIED"
  | "DOMAIN_NOT_AVAILABLE"
  | "INTERNAL_ERROR";

export class HealthOSError extends Error {
  readonly code: HealthOSErrorCode;
  readonly details: Record<string, unknown>;
  readonly traceId?: string;

  constructor(code: HealthOSErrorCode, message: string, details: Record<string, unknown> = {}, traceId?: string) {
    super(message);
    this.name = "HealthOSError";
    this.code = code;
    this.details = details;
    this.traceId = traceId;
  }
}

export function isHealthOSError(e: unknown): e is HealthOSError {
  return e instanceof HealthOSError;
}
