// LocalFileKnowledgeSourceProvider — loads knowledge source packages from the repo
// (synthetic fixtures for Round 1; real medical sources are a later resource phase).
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { KnowledgeSourceProvider, KnowledgeSourcePackage } from "../../contracts/providers.contract.js";
import { repoRootOf } from "../fixtures/synthetic-fixtures.js";

export interface LocalFileKnowledgeSourceConfig {
  /** Directory that contains <sourceId>/manifest.json and <sourceId>/evidence.json */
  sourcesDir: string;
}

export class LocalFileKnowledgeSourceProvider implements KnowledgeSourceProvider {
  constructor(private readonly config: LocalFileKnowledgeSourceConfig) {}

  async loadPackages(): Promise<KnowledgeSourcePackage[]> {
    const dir = path.isAbsolute(this.config.sourcesDir)
      ? this.config.sourcesDir
      : path.join(repoRootOf(import.meta.url), this.config.sourcesDir);
    if (!existsSync(dir)) return [];
    const packages: KnowledgeSourcePackage[] = [];
    for (const entry of readdirSync(dir)) {
      const full = path.join(dir, entry);
      if (!statSync(full).isDirectory()) continue;
      const manifestFile = path.join(full, "manifest.json");
      const evidenceFile = path.join(full, "evidence.json");
      if (!existsSync(manifestFile) || !existsSync(evidenceFile)) continue;
      const manifest = JSON.parse(readFileSync(manifestFile, "utf8"));
      const evidenceUnits = JSON.parse(readFileSync(evidenceFile, "utf8"));
      packages.push({
        source: {
          id: manifest.source_id,
          title: manifest.title,
          publisher: manifest.publisher,
          sourceType: manifest.source_type,
          version: manifest.version,
          publicationDate: manifest.publication_date,
          jurisdiction: manifest.jurisdiction,
          applicability: manifest.applicability,
          uri: manifest.source_url,
          checksum: manifest.checksum,
          status: manifest.status,
          verified: manifest.review?.technical_verified === true && manifest.review?.medical_reviewed === true,
        },
        evidenceUnits,
      });
    }
    return packages;
  }
}
