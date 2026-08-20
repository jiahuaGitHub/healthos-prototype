import { HealthOSError } from "../domain/errors.js";
import { newId } from "../domain/ids.js";
import { codeOf } from "../domain/value-guards.js";
const REQUIRED_CAPABILITIES = ["health_data", "medical_knowledge", "reasoning", "safety", "intervention"];
export class DomainRegistryServiceImpl {
    store;
    bus;
    instances = new Map();
    constructor(store, bus) {
        this.store = store;
        this.bus = bus;
    }
    availableCapabilities() {
        return [...REQUIRED_CAPABILITIES];
    }
    async validateManifest(manifest) {
        const errors = [];
        if (!manifest.id || !/^healthos\.domain\.[a-z0-9-]+$/.test(manifest.id)) {
            errors.push(`manifest.id must match healthos.domain.<id> (got "${manifest.id}")`);
        }
        if (!manifest.version)
            errors.push("manifest.version is required");
        if (!manifest.display_name)
            errors.push("manifest.display_name is required");
        for (const cap of Object.keys(manifest.requires ?? {})) {
            if (!this.availableCapabilities().includes(cap)) {
                errors.push(`requires unknown capability "${cap}"`);
            }
        }
        return errors;
    }
    async register(pack) {
        const errors = await this.validateManifest(pack.manifest);
        if (errors.length > 0) {
            await this.recordDescriptor(pack.manifest, "FAILED", { failure: errors.join("; ") });
            throw new HealthOSError("DOMAIN_NOT_AVAILABLE", `pack ${pack.manifest.id} failed validation`, { errors });
        }
        // Run pack self-tests before activation (09 §9, DL-001).
        for (const test of pack.selfTests()) {
            try {
                await test.run();
            }
            catch (e) {
                await this.recordDescriptor(pack.manifest, "FAILED", { failure: `self-test ${test.id}: ${e.message}` });
                throw new HealthOSError("DOMAIN_NOT_AVAILABLE", `pack ${pack.manifest.id} self-test ${test.id} failed`, { errors: [e.message] });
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
    async unregister(domainId) {
        const descriptor = await this.get(domainId);
        if (!descriptor)
            throw new HealthOSError("NOT_FOUND", `domain ${domainId} not registered`);
        if (descriptor.lifecycle === "UNLOADED")
            return;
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
    async get(domainId) {
        const rec = await this.store.get("domain-descriptors", domainId);
        return rec ?? null;
    }
    async list() {
        const all = await this.store.list("domain-descriptors");
        return all;
    }
    async resolveForContext(input) {
        const descriptors = [];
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
    async getInstance(domainId) {
        return this.instances.get(domainId) ?? null;
    }
    async recordDescriptor(manifest, lifecycle, extra = {}) {
        const existing = await this.get(manifest.id);
        const descriptor = {
            manifest,
            lifecycle,
            activatedAt: extra.activatedAt ?? existing?.activatedAt,
            unloadedAt: extra.unloadedAt,
            failure: extra.failure,
        };
        await this.store.save("domain-descriptors", { ...descriptor, id: manifest.id });
    }
}
//# sourceMappingURL=domain-registry.service.js.map