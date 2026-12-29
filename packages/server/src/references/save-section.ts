import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import {
  DesignReferenceEntry,
  SaveReferenceInput
} from "@riquex/shared";
import type { ReferenceWriter } from "./writer.js";
import { normalizePosix } from "../storage/paths.js";
import { buildNotesMarkdown, slugify } from "./notes.js";

export async function saveFromExtraction(store: ReferenceWriter, input: SaveReferenceInput): Promise<DesignReferenceEntry> {
  await store.ensureDirs();
  const extraction = await store.getExtraction(input.extractionId);
  if (!extraction) {
    throw new Error(
      `No se encontró la extracción "${input.extractionId}". Vuelve a analizar la URL primero.`
    );
  }

  const candidate = extraction.sections.find((s) => s.sectionId === input.sectionId);
  if (!candidate) {
    throw new Error(
      `No existe la sección "${input.sectionId}" dentro de la extracción "${input.extractionId}".`
    );
  }

  const hostSlug = slugify(extraction.hostname, 24);
  const id = `${hostSlug}--${input.category}--${crypto.randomBytes(3).toString("hex")}`;
  const itemDir = path.join(store.itemsDir, id);
  await fsp.mkdir(itemDir, { recursive: true });

  const desktopDst = path.join(itemDir, "desktop.jpg");
  await fsp.copyFile(candidate.desktopImagePath, desktopDst);

  let mobileDstPath: string | null = null;
  if (candidate.mobileImagePath && fs.existsSync(candidate.mobileImagePath)) {
    const mobileDst = path.join(itemDir, "mobile.jpg");
    await fsp.copyFile(candidate.mobileImagePath, mobileDst);
    mobileDstPath = normalizePosix(mobileDst);
  }

  let skeletonPath: string | null = null;
  const rawSkeleton = (input.skeletonHtml || candidate.skeletonHtml || candidate.cleanHtmlPreview || "").trim();
  if (rawSkeleton.length > 0) {
    const skelFile = path.join(itemDir, "skeleton.html");
    await fsp.writeFile(skelFile, rawSkeleton + "\n", "utf-8");
    skeletonPath = normalizePosix(skelFile);
  }

  const now = new Date().toISOString();
  const tone =
    input.tone ??
    candidate.sectionTone ??
    candidate.metrics.sectionTone ??
    extraction.paletteSummary.tone ??
    "light";
  const notesFile = path.join(itemDir, "notes.md");

  const entry: DesignReferenceEntry = {
    id,
    title: input.title.trim(),
    sourceUrl: extraction.url,
    sourceHostname: extraction.hostname,
    category: input.category,
    register: input.register,
    tone,
    density: input.density,
    curatedBy: input.curatedBy ?? "auto",
    sourceType: "url",
    industries: Array.from(
      new Set(input.industries.map((s) => s.trim().toLowerCase()).filter(Boolean))
    ),
    tags: Array.from(new Set(input.tags.map((s) => s.trim().toLowerCase()).filter(Boolean))),
    layoutAnatomy: input.layoutAnatomy.trim(),
    whyItWorks: input.whyItWorks.map((s) => s.trim()).filter(Boolean),
    avoidCopying: input.avoidCopying.map((s) => s.trim()).filter(Boolean),
    userNotes: input.userNotes.trim(),
    metrics: candidate.metrics,
    desktopImagePath: normalizePosix(desktopDst),
    mobileImagePath: mobileDstPath,
    notesFile: normalizePosix(notesFile),
    skeletonHtmlPath: skeletonPath,
    designTokensPath: null,
    sectionImagePaths: [],
    createdAt: now,
    updatedAt: now,
    usageCount: 0,
    lastUsedAt: null
  };

  store.suppressWatcherFor(id);
  await fsp.writeFile(notesFile, buildNotesMarkdown(entry), "utf-8");
  await fsp.writeFile(
    path.join(itemDir, "meta.json"),
    JSON.stringify(entry, null, 2) + "\n",
    "utf-8"
  );

  const existing = await store.readIndex();
  const next = [entry, ...existing.filter((e) => e.id !== entry.id)];
  await store.writeIndex(next);

  return entry;
}
