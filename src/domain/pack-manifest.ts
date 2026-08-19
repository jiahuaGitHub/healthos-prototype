// Shared pack-manifest loader — resolves manifest.yaml relative to the pack directory
// in BOTH source and compiled (dist) layouts by walking up from import.meta.url.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseYamlSubset, type YamlValue } from "./yaml-mini.js";
import type { DomainPackManifest } from "./pack.js";

export function loadPackManifest(moduleUrl: string, relativeManifest: string): DomainPackManifest {
  const currentDir = path.dirname(fileURLToPath(moduleUrl));
  // manifest.yaml sits next to the pack module (copied into dist by the build).
  const manifestPath = path.resolve(currentDir, relativeManifest);
  const raw = readFileSync(manifestPath, "utf8");
  return normalizeManifest(parseYamlSubset(raw));
}

function normalizeManifest(parsed: Record<string, YamlValue>): DomainPackManifest {
  const requires: Record<string, string> = {};
  const requiresRaw = parsed.requires;
  if (requiresRaw && typeof requiresRaw === "object" && !Array.isArray(requiresRaw)) {
    for (const [k, v] of Object.entries(requiresRaw)) requires[k] = String(v);
  }
  const contributesRaw = parsed.contributes;
  const uiMetadata: "optional" | "none" =
    (contributesRaw as Record<string, YamlValue> | undefined)?.ui_metadata === "optional" ? "optional" : "none";
  const contributes = {
    terminology: Boolean((contributesRaw as Record<string, YamlValue> | undefined)?.terminology ?? false),
    metrics: Boolean((contributesRaw as Record<string, YamlValue> | undefined)?.metrics ?? false),
    knowledge_queries: Boolean((contributesRaw as Record<string, YamlValue> | undefined)?.knowledge_queries ?? false),
    rules: Boolean((contributesRaw as Record<string, YamlValue> | undefined)?.rules ?? false),
    assessments: Boolean((contributesRaw as Record<string, YamlValue> | undefined)?.assessments ?? false),
    intervention_templates: Boolean((contributesRaw as Record<string, YamlValue> | undefined)?.intervention_templates ?? false),
    workflows: Boolean((contributesRaw as Record<string, YamlValue> | undefined)?.workflows ?? false),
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
