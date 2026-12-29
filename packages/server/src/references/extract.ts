import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import {
  ExtractUrlInput,
  UrlExtractionResult,
  UrlExtractionResultSchema
} from "@riquex/shared";
import { extractUrlSections } from "../browser/extraction/extract.js";

async function pruneStaging(stagingDir: string, keepLatest = 15): Promise<void> {
  try {
    const dirs = await fsp.readdir(stagingDir, { withFileTypes: true });
    const withMtime = await Promise.all(
      dirs
        .filter((d) => d.isDirectory())
        .map(async (d) => {
          const full = path.join(stagingDir, d.name);
          const stat = await fsp.stat(full);
          return { full, mtimeMs: stat.mtimeMs };
        })
    );
    withMtime.sort((a, b) => b.mtimeMs - a.mtimeMs);
    for (const stale of withMtime.slice(keepLatest)) {
      await fsp.rm(stale.full, { recursive: true, force: true }).catch(() => {});
    }
  } catch {
    // non-fatal cleanup
  }
}

export async function extractFromUrl(stagingDir: string, input: ExtractUrlInput): Promise<UrlExtractionResult> {
  const result = await extractUrlSections(input, stagingDir);
  void pruneStaging(stagingDir, 15);
  return result;
}

export async function getExtraction(stagingDir: string, extractionId: string): Promise<UrlExtractionResult | null> {
  const safeId = path.basename(extractionId);
  const metaPath = path.join(stagingDir, safeId, "extraction.json");
  if (!fs.existsSync(metaPath)) return null;
  try {
    const raw = await fsp.readFile(metaPath, "utf-8");
    const parsed = UrlExtractionResultSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
