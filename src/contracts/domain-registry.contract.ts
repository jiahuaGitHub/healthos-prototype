// DomainRegistry contract (06-SERVICE-CONTRACTS.md §7, 09-DOMAIN-PACK-SPEC.md).
import type { DomainPack, DomainPackDescriptor, DomainPackManifest } from "../domain/pack.js";
import type { PatientSnapshot } from "../domain/patient-snapshot.js";

export interface DomainResolutionRequest {
  subjectId: string;
  snapshot: PatientSnapshot;
  purpose: "assessment" | "recommendation-draft" | "review";
}

export interface DomainRegistry {
  register(pack: DomainPack): Promise<void>;
  unregister(domainId: string): Promise<void>;
  get(domainId: string): Promise<DomainPackDescriptor | null>;
  list(): Promise<DomainPackDescriptor[]>;
  resolveForContext(input: DomainResolutionRequest): Promise<DomainPackDescriptor[]>;
  /** Access the pack instance (for flow hooks). */
  getInstance(domainId: string): Promise<DomainPack | null>;
  /** Capabilities that a pack may require (validated against what the runtime provides). */
  availableCapabilities(): string[];
  validateManifest(manifest: DomainPackManifest): Promise<string[]>;
}
