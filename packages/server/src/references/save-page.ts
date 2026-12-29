import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import {
  DEFAULT_REFERENCE_METRICS,
  DesignReferenceEntry,
  PageDesignTokens,
  SaveFullPageReferenceInput
} from "@riquex/shared";
import type { ReferenceWriter } from "./writer.js";
import { normalizePosix } from "../storage/paths.js";
import { buildNotesMarkdown, slugify } from "./notes.js";

/**
 * Saves an entire extracted webpage as a single `full-page` reference bundling:
 * - `desktop.jpg` (full-page overview)
 * - `sections/sec-XX.jpg` (crisp Retina section crops so long pages stay legible)
 * - `design-tokens.json` (global palette, Google Fonts, type scale, radii & ordered section map)
 * - `skeleton.html` (combined structural blueprint)
 */
export async function saveFullPageFromExtraction(store: ReferenceWriter,
  input: SaveFullPageReferenceInput
): Promise<DesignReferenceEntry> {
  await store.ensureDirs();
  const extraction = await store.getExtraction(input.extractionId);
  if (!extraction) {
    throw new Error(
      `No se encontró la extracción "${input.extractionId}". Vuelve a analizar la URL primero.`
    );
  }

  const hostSlug = slugify(extraction.hostname, 24);
  const id = `${hostSlug}--full-page--${crypto.randomBytes(3).toString("hex")}`;
  const itemDir = path.join(store.itemsDir, id);
  const sectionsDir = path.join(itemDir, "sections");
  await fsp.mkdir(sectionsDir, { recursive: true });

  const includedSections =
    input.sectionIds && input.sectionIds.length > 0
      ? extraction.sections.filter((s) => input.sectionIds!.includes(s.sectionId))
      : extraction.sections;

  // Copy full-page overview as desktop.jpg (fallback to first section)
  const desktopDst = path.join(itemDir, "desktop.jpg");
  const overviewSrc =
    extraction.fullPageImagePath && fs.existsSync(extraction.fullPageImagePath)
      ? extraction.fullPageImagePath
      : includedSections[0]?.desktopImagePath;
  if (!overviewSrc || !fs.existsSync(overviewSrc)) {
    throw new Error("La extracción no contiene capturas válidas para guardar la página completa.");
  }
  await fsp.copyFile(overviewSrc, desktopDst);

  // Copy crisp per-section Retina crops
  const sectionImagePaths: string[] = [];
  for (const sec of includedSections.slice(0, 14)) {
    if (!fs.existsSync(sec.desktopImagePath)) continue;
    const dstName = `${sec.sectionId}.jpg`;
    const dstPath = path.join(sectionsDir, dstName);
    await fsp.copyFile(sec.desktopImagePath, dstPath);
    sectionImagePaths.push(normalizePosix(dstPath));
  }

  // Build / persist design-tokens.json
  const baseTokens: PageDesignTokens = extraction.designTokens
    ? {
        ...extraction.designTokens,
        sectionCount: includedSections.length,
        sectionsOutline: includedSections.map((sec) => ({
          sectionId: sec.sectionId,
          index: sec.index,
          category: sec.suggestedCategory,
          title: sec.suggestedTitle,
          tone: sec.sectionTone,
          height: sec.bbox.height,
          layoutType: sec.metrics.layoutType,
          headingText: sec.headingText,
          imageFileName: `${sec.sectionId}.jpg`
        }))
      }
    : {
        googleFontsUrls: extraction.googleFontsUrls,
        fontFamilies: extraction.fontFamilies,
        typeScale: { display: "", h1: "", h2: "", h3: "", body: "", mono: "" },
        palette: {
          bg: extraction.paletteSummary.bg,
          surface: "",
          text: extraction.paletteSummary.text,
          muted: "",
          accent: "",
          border: ""
        },
        radii: { button: "0px", card: "0px" },
        maxWidth: "1440px",
        sectionCount: includedSections.length,
        sectionsOutline: includedSections.map((sec) => ({
          sectionId: sec.sectionId,
          index: sec.index,
          category: sec.suggestedCategory,
          title: sec.suggestedTitle,
          tone: sec.sectionTone,
          height: sec.bbox.height,
          layoutType: sec.metrics.layoutType,
          headingText: sec.headingText,
          imageFileName: `${sec.sectionId}.jpg`
        }))
      };

  const designTokensFile = path.join(itemDir, "design-tokens.json");
  await fsp.writeFile(designTokensFile, JSON.stringify(baseTokens, null, 2) + "\n", "utf-8");

  // Combined compact structural skeleton across all sections
  const skeletonParts = includedSections
    .map(
      (sec, idx) =>
        `<!-- ${String(idx + 1).padStart(2, "0")} [${sec.suggestedCategory}] ${sec.suggestedTitle} (${sec.bbox.width}x${sec.bbox.height}px, ${sec.sectionTone}) -->\n${(sec.skeletonHtml || sec.cleanHtmlPreview || "").slice(0, 900)}`
    )
    .join("\n\n")
    .slice(0, 9500);

  let skeletonPath: string | null = null;
  if (skeletonParts.trim()) {
    const skelFile = path.join(itemDir, "skeleton.html");
    await fsp.writeFile(skelFile, skeletonParts.trim() + "\n", "utf-8");
    skeletonPath = normalizePosix(skelFile);
  }

  const totalHeight = includedSections.reduce((acc, s) => acc + s.bbox.height, 0);
  const avgPadY =
    includedSections.length > 0
      ? Math.round(
          includedSections.reduce((acc, s) => acc + s.metrics.paddingY, 0) /
            includedSections.length
        )
      : 64;
  const heroSec =
    includedSections.find((s) => s.suggestedCategory === "hero") ?? includedSections[0];

  const outlineSummary = includedSections
    .map((s, idx) => `${String(idx + 1).padStart(2, "0")} ${s.suggestedCategory} (${s.suggestedTitle})`)
    .join(" → ");

  const defaultAnatomy =
    `Página completa de ${includedSections.length} bandas (${extraction.hostname}): ${outlineSummary}. ` +
    `Tipografía: ${extraction.fontFamilies.join(" + ") || "Sans"}; paleta base bg ${extraction.paletteSummary.bg || "auto"} / texto ${extraction.paletteSummary.text || "auto"}.`;

  const tone = input.tone ?? extraction.paletteSummary.tone ?? "light";
  const now = new Date().toISOString();
  const notesFile = path.join(itemDir, "notes.md");

  const entry: DesignReferenceEntry = {
    id,
    title: input.title.trim(),
    sourceUrl: extraction.url,
    sourceHostname: extraction.hostname,
    category: "full-page",
    register: input.register,
    tone,
    density: input.density,
    curatedBy: input.curatedBy ?? "auto",
    sourceType: "url",
    industries: Array.from(
      new Set(input.industries.map((s) => s.trim().toLowerCase()).filter(Boolean))
    ),
    tags: Array.from(
      new Set(
        ["full-page", tone, ...input.tags].map((s) => s.trim().toLowerCase()).filter(Boolean)
      )
    ),
    layoutAnatomy: (input.layoutAnatomy?.trim() || defaultAnatomy).slice(0, 1200),
    whyItWorks:
      input.whyItWorks && input.whyItWorks.length > 0
        ? input.whyItWorks.map((s) => s.trim()).filter(Boolean)
        : [
            input.userNotes.trim() ||
              `Sistema completo de ${includedSections.length} secciones coherentes en tono ${tone} capturado desde ${extraction.hostname}`,
            `Incluye design-tokens.json y ${sectionImagePaths.length} recortes Retina por sección para reconstrucción de alta fidelidad`
          ],
    avoidCopying:
      input.avoidCopying && input.avoidCopying.length > 0
        ? input.avoidCopying.map((s) => s.trim()).filter(Boolean)
        : [`No copiar marca, logos ni textos literales de ${extraction.hostname}`],
    userNotes: input.userNotes.trim(),
    metrics: {
      ...DEFAULT_REFERENCE_METRICS,
      width: 1440,
      height: totalHeight || 900,
      paddingY: avgPadY,
      maxWidth: baseTokens.maxWidth,
      layoutType: heroSec?.metrics.layoutType ?? "block",
      fontFamilies: extraction.fontFamilies,
      googleFontsUrls: extraction.googleFontsUrls,
      headingPx: heroSec?.metrics.headingPx ?? null,
      headingWeight: heroSec?.metrics.headingWeight ?? "",
      bodyPx: heroSec?.metrics.bodyPx ?? null,
      borderRadius: baseTokens.radii.button || "0px",
      backgroundColor: baseTokens.palette.bg || extraction.paletteSummary.bg,
      textColor: baseTokens.palette.text || extraction.paletteSummary.text,
      mutedTextColor: baseTokens.palette.muted,
      accentColor: baseTokens.palette.accent,
      borderColor: baseTokens.palette.border,
      sectionTone: tone,
      hasMedia: includedSections.some((s) => s.metrics.hasMedia),
      hasInteractive: includedSections.some((s) => s.metrics.hasInteractive)
    },
    desktopImagePath: normalizePosix(desktopDst),
    mobileImagePath: null,
    notesFile: normalizePosix(notesFile),
    skeletonHtmlPath: skeletonPath,
    designTokensPath: normalizePosix(designTokensFile),
    sectionImagePaths,
    createdAt: now,
    updatedAt: now,
    usageCount: 0,
    lastUsedAt: null
  };

  store.suppressWatcherFor(id);
  await fsp.writeFile(notesFile, buildNotesMarkdown(entry, baseTokens), "utf-8");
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
