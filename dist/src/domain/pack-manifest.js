// Shared pack-manifest loader — resolves manifest.yaml relative to the pack directory
// in BOTH source and compiled (dist) layouts by walking up from import.meta.url.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseYamlSubset } from "./yaml-mini.js";
export function loadPackManifest(moduleUrl, relativeManifest) {
    const currentDir = path.dirname(fileURLToPath(moduleUrl));
    // manifest.yaml sits next to the pack module (copied into dist by the build).
    const manifestPath = path.resolve(currentDir, relativeManifest);
    const raw = readFileSync(manifestPath, "utf8");
    return normalizeManifest(parseYamlSubset(raw));
}
function normalizeManifest(parsed) {
    const requires = {};
    const requiresRaw = parsed.requires;
    if (requiresRaw && typeof requiresRaw === "object" && !Array.isArray(requiresRaw)) {
        for (const [k, v] of Object.entries(requiresRaw))
            requires[k] = String(v);
    }
    const contributesRaw = parsed.contributes;
    const uiMetadata = contributesRaw?.ui_metadata === "optional" ? "optional" : "none";
    const contributes = {
        terminology: Boolean(contributesRaw?.terminology ?? false),
        metrics: Boolean(contributesRaw?.metrics ?? false),
        knowledge_queries: Boolean(contributesRaw?.knowledge_queries ?? false),
        rules: Boolean(contributesRaw?.rules ?? false),
        assessments: Boolean(contributesRaw?.assessments ?? false),
        intervention_templates: Boolean(contributesRaw?.intervention_templates ?? false),
        workflows: Boolean(contributesRaw?.workflows ?? false),
        ui_metadata: uiMetadata,
    };
    return {
        id: String(parsed.id),
        version: String(parsed.version),
        status: parsed.status === "stable" ? "stable" : "experimental",
        display_name: String(parsed.display_name),
        requires,
        contributes,
    };
}
//# sourceMappingURL=pack-manifest.js.map