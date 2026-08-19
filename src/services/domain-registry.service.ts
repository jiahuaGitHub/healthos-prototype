// DomainRegistryService — registers and resolves Domain Packs (06 §7, 09).
// Does NOT store health facts, does NOT reason, does NOT execute recommendations,
// and grants packs no unrestricted system access.
import type { DomainRegistry, DomainResolutionRequest } from "../contracts/domain-registry.contract.js";
import type { DataProvider, EventBus } from "../contracts/providers.contract.js";
import type { DomainPack, DomainPackDescriptor, DomainPackManifest, PackLifecycleStatus } from "../domain/pack.js";
import { HealthOSError } from "../domain/errors.js";
import { newId } from "../domain/ids.js";
import { codeOf } from "../domain/value-guards.js";

const REQUIRED_CAPABILITIES = ["health_data", "medical_knowledge", "reasoning", "safety", "intervention"];

export class DomainRegistryServiceImpl implements DomainRegistry {
  private readonly instances = new Map<string, DomainPack>();

  constructor(
    private readonly store: DataProvider,
    private readonly bus: EventBus
  ) {}

  availableCapabilities(): string[] {
    return [...REQUIRED_CAPABILITIES];
  }

  async validateManifest(manifest: DomainPackManifest): Promise<string[]> {
    const errors: string[] = [];
    if (!manifest.id || !/^healthos\.domain\.[a-z0-9-]+$/.test(manifest.id)) {
      errors.push(`manifest.id must match healthos.domain.<id> (got "${manifest.id}")`);
    }
    if (!manifest.version) errors.push("manifest.version is required");
    if (!manifest.display_name) errors.push("manifest.display_name is required");
    for (const cap of Object.keys(manifest.requires ?? {})) {
      if (!this.availableCapabilities().includes(cap)) {
        errors.push(`requires unknown capability "${cap}"`);
      }
    }
    return errors;
  }

  async register(pack: DomainPack): Promise<void> {
    const errors = await this.validateManifest(pack.manifest);
    if (errors.length > 0) {
      await this.recordDescriptor(pack.manifest, "FAILED", { failure: errors.join("; ") });
      throw new HealthOSError("DOMAIN_NOT_AVAILABLE", `pack ${pack.manifest.id} failed validation`, { errors });
    }
    // Run pack self-tests before activation (09 §9, DL-001).
    for (const test of pack.selfTests()) {
      try {
        await test.run();
      } catch (e) {
        await this.recordDescriptor(pack.manifest, "FAILED", { failure: `self-test ${test.id}: ${(e as Error).message}` });
        throw new HealthOSError("DOMAIN_NOT_AVAILABLE", `pack ${pack.manifest.id} self-test ${test.id} failed`, { errors: [(e as Error).message] });
      }
    }
    this.instances.set(pack.manifest.id, pack);
    await this.recordDescriptor(pack.manifest, "ACTIVE", { activatedAt: new Date().toISOString() });
    await this.bus.publish({
      eventId: newId("evt"),
      eventType: "domain.pack.activated",
      schemaVersion: 1,
      occurredAt: new Date().toISOString(),
      traceId: newId("trace"),
      producer: "domain-registry",
      durability: "transient-runtime",
      payload: { domainId: pack.manifest.id, version: pack.manifest.version },
    });
  }

  async unregister(domainId: string): Promise<void> {
    const descriptor = await this.get(domainId);
    if (!descriptor) throw new HealthOSError("NOT_FOUND", `domain ${domainId} not registered`);
    if (descriptor.lifecycle === "UNLOADED") return;
    // DRAINING: stop new workflows (remove instance), preserve historical records.
    this.instances.delete(domainId);
    await this.recordDescriptor(descriptor.manifest, "UNLOADED", { unloadedAt: new Date().toISOString() });
    await this.bus.publish({
      eventId: newId("evt"),
      eventType: "domain.pack.unloaded",
      schemaVersion: 1,
      occurredAt: new Date().toISOString(),
      traceId: newId("trace"),
      producer: "domain-registry",
      durability: "transient-runtime",
      payload: { domainId },
    });
  }

  async get(domainId: string): Promise<DomainPackDescriptor | null> {
    const rec = await this.store.get<DomainPackDescriptor & { id: string }>("domain-descriptors", domainId);
    return rec ?? null;
  }

  async list(): Promise<DomainPackDescriptor[]> {
    const all = await this.store.list("domain-descriptors");
    return all as unknown as DomainPackDescriptor[];
  }

  async resolveForContext(input: DomainResolutionRequest): Promise<DomainPackDescriptor[]> {
    const descriptors: DomainPackDescriptor[] = [];
    const factCodes = new Set(input.snapshot.facts.map((f) => codeOf(f)));
    for (const [domainId, pack] of this.instances) {
      const metrics = pack.metrics();
      const matched = metrics.filter((m) => m.reads.some((code) => factCodes.has(code)));
      if (matched.length > 0 || input.purpose === "review") {
        descriptors.push({
          manifest: pack.manifest,
          lifecycle: "ACTIVE",
          activatedAt: (await this.get(domainId))?.activatedAt,
        });
      }
    }
    return descriptors;
  }

  async getInstance(domainId: string): Promise<DomainPack | null> {
    return this.instances.get(domainId) ?? null;
  }

  private async recordDescriptor(manifest: DomainPackManifest, lifecycle: PackLifecycleStatus, extra: Partial<DomainPackDescriptor> = {}): Promise<void> {
    const existing = await this.get(manifest.id);
    const descriptor: DomainPackDescriptor = {
      manifest,
      lifecycle,
      activatedAt: extra.activatedAt ?? existing?.activatedAt,
      unloadedAt: extra.unloadedAt,
      failure: extra.failure,
    };
    await this.store.save("domain-descriptors", { ...descriptor, id: manifest.id } as never);
  }
}
