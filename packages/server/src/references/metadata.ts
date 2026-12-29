import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_REFERENCE_METRICS,
  DesignReferenceEntry,
  DesignReferenceEntrySchema,
  REFERENCE_CATEGORIES,
  ReferenceCategory,
  ReferenceRegister,
  ReferenceTone
} from "@riquex/shared";
import { normalizePosix } from "../storage/paths.js";

const VALID_CATEGORY_SET = new Set<string>(REFERENCE_CATEGORIES);

function coerceCategory(raw: unknown): ReferenceCategory {
  if (typeof raw === "string") {
    const clean = raw.trim().toLowerCase().replace(/[\s_]+/g, "-");
    if (VALID_CATEGORY_SET.has(clean)) return clean as ReferenceCategory;
    if (/^(mobile|mobile-app|app|app-ui|screen|screens|page|landing|fullpage|website|web)$/.test(clean)) {
      return "full-page";
    }
    if (/^(nav|header|navigation|topbar|menu)$/.test(clean)) return "navbar";
    if (/^(feature|features|section|benefits|value-prop)$/.test(clean)) return "feature-band";
    if (/^(bento-grid|grid)$/.test(clean)) return "bento";
    if (/^(editorial|index|archive|manifesto)$/.test(clean)) return "editorial-index";
    if (/^(price|plans|tiers)$/.test(clean)) return "pricing";
    if (/^(testimonials?|reviews?|logos|clients?)$/.test(clean)) return "social-proof";
    if (/^(call-to-action|contact|banner)$/.test(clean)) return "cta";
    if (/^(dashboard|admin|workspace|panel|shell)$/.test(clean)) return "dashboard-shell";
    if (/^(table|datagrid|list|crud)$/.test(clean)) return "data-table";
    if (/^(cards?|catalog|gallery|feed|profile)$/.test(clean)) return "card-system";
    if (/^(widget|calculator|modal|form|component)$/.test(clean)) return "interactive-widget";
  }
  return "other";
}

function coerceRegister(raw: unknown): ReferenceRegister {
  if (raw === "brand" || raw === "product") return raw;
  if (typeof raw === "string" && /product|app|ui|saas|dashboard|mobile|tool|admin/i.test(raw)) {
    return "product";
  }
  return "brand";
}

function coerceTone(raw: unknown): ReferenceTone {
  if (raw === "light" || raw === "dark" || raw === "tinted") return raw;
  if (typeof raw === "string") {
    if (/oscuro|dark|black|night|noir/i.test(raw)) return "dark";
    if (/claro|light|white|paper/i.test(raw)) return "light";
    if (/tint|warm|cream|pastel|beige/i.test(raw)) return "tinted";
  }
  return "dark";
}

function coerceDensity(raw: unknown): "airy" | "balanced" | "dense" {
  if (raw === "airy" || raw === "balanced" || raw === "dense") return raw;
  if (typeof raw === "string") {
    if (/air|spacious|open|minimal/i.test(raw)) return "airy";
    if (/dens|compact|tight/i.test(raw)) return "dense";
  }
  return "balanced";
}

function coerceCuratedBy(raw: unknown): "auto" | "user" | "ai" {
  if (raw === "auto" || raw === "user" || raw === "ai") return raw;
  if (typeof raw === "string") {
    if (/ai|ia|agent|antigravity/i.test(raw)) return "ai";
    if (/auto/i.test(raw)) return "auto";
  }
  return "user";
}

function coerceSourceType(raw: unknown): "url" | "upload" | "canvas-frame" {
  if (raw === "url" || raw === "upload" || raw === "canvas-frame") return raw;
  return "upload";
}

function coerceStringList(raw: unknown, lowercase = false): string[] {
  const arr = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? raw.split(",")
      : [];
  const items = arr
    .filter((x): x is string | number => typeof x === "string" || typeof x === "number")
    .map((x) => String(x).trim())
    .map((x) => (lowercase ? x.toLowerCase() : x))
    .filter(Boolean);
  return Array.from(new Set(items));
}

function coerceFiniteNumber(raw: unknown, fallback: number): number {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw === "string") {
    const m = raw.trim().match(/-?\d+(?:\.\d+)?/);
    if (m) {
      const n = Number(m[0]);
      if (Number.isFinite(n)) return n;
    }
  }
  return fallback;
}

function coerceNullableNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw === "string") {
    const m = raw.trim().match(/-?\d+(?:\.\d+)?/);
    if (m) {
      const n = Number(m[0]);
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
}

function coerceString(raw: unknown, fallback = ""): string {
  if (typeof raw === "string") return raw;
  if (typeof raw === "number" && Number.isFinite(raw)) return String(raw);
  return fallback;
}

function normalizeMetrics(raw: unknown, fallbackTone: ReferenceTone) {
  const src = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const layoutRaw = typeof src.layoutType === "string" ? src.layoutType.trim().toLowerCase() : "";
  const layoutType: "grid" | "flex" | "block" =
    layoutRaw === "grid" || layoutRaw === "flex" || layoutRaw === "block"
      ? layoutRaw
      : DEFAULT_REFERENCE_METRICS.layoutType;

  return {
    ...DEFAULT_REFERENCE_METRICS,
    width: coerceFiniteNumber(src.width, DEFAULT_REFERENCE_METRICS.width),
    height: coerceFiniteNumber(src.height, DEFAULT_REFERENCE_METRICS.height),
    paddingY: coerceFiniteNumber(src.paddingY, DEFAULT_REFERENCE_METRICS.paddingY),
    paddingTop: coerceFiniteNumber(src.paddingTop, DEFAULT_REFERENCE_METRICS.paddingTop),
    paddingBottom: coerceFiniteNumber(src.paddingBottom, DEFAULT_REFERENCE_METRICS.paddingBottom),
    paddingX: coerceFiniteNumber(src.paddingX, DEFAULT_REFERENCE_METRICS.paddingX),
    maxWidth: coerceString(src.maxWidth, DEFAULT_REFERENCE_METRICS.maxWidth),
    layoutType,
    gridColumns: coerceString(src.gridColumns, ""),
    gap: coerceString(src.gap, ""),
    fontFamilies: coerceStringList(src.fontFamilies, false),
    googleFontsUrls: coerceStringList(src.googleFontsUrls, false),
    headingPx: coerceNullableNumber(src.headingPx),
    headingWeight: coerceString(src.headingWeight, ""),
    headingLineHeight: coerceString(src.headingLineHeight, ""),
    headingLetterSpacing: coerceString(src.headingLetterSpacing, ""),
    bodyPx: coerceNullableNumber(src.bodyPx),
    eyebrowFont: coerceString(src.eyebrowFont, ""),
    eyebrowPx: coerceNullableNumber(src.eyebrowPx),
    buttonFont: coerceString(src.buttonFont, ""),
    buttonPx: coerceNullableNumber(src.buttonPx),
    borderRadius: coerceString(src.borderRadius, DEFAULT_REFERENCE_METRICS.borderRadius),
    backgroundColor: coerceString(src.backgroundColor, ""),
    backgroundGradient: coerceString(src.backgroundGradient, ""),
    textColor: coerceString(src.textColor, ""),
    mutedTextColor: coerceString(src.mutedTextColor, ""),
    accentColor: coerceString(src.accentColor, ""),
    borderColor: coerceString(src.borderColor, ""),
    boxShadow: coerceString(src.boxShadow, ""),
    sectionTone: src.sectionTone !== undefined ? coerceTone(src.sectionTone) : fallbackTone,
    hasMedia: typeof src.hasMedia === "boolean" ? src.hasMedia : DEFAULT_REFERENCE_METRICS.hasMedia,
    hasInteractive:
      typeof src.hasInteractive === "boolean"
        ? src.hasInteractive
        : DEFAULT_REFERENCE_METRICS.hasInteractive,
    truncated:
      typeof src.truncated === "boolean" ? src.truncated : DEFAULT_REFERENCE_METRICS.truncated
  };
}

export function parseReferenceEntryResilient(
  raw: unknown,
  itemDir?: string
): { entry: DesignReferenceEntry; normalized: boolean } | null {
  if (!raw || typeof raw !== "object") return null;
  const strict = DesignReferenceEntrySchema.safeParse(raw);
  if (strict.success) {
    return { entry: strict.data, normalized: false };
  }

  const obj = raw as Record<string, unknown>;
  const idFromDir = itemDir ? path.basename(itemDir) : "";
  const id = coerceString(obj.id, idFromDir).trim();
  if (!id) return null;

  const tone = coerceTone(obj.tone);
  const category = coerceCategory(obj.category);
  const now = new Date().toISOString();

  let desktopImagePath = coerceString(obj.desktopImagePath, "").trim();
  if (!desktopImagePath && itemDir) {
    for (const ext of ["png", "jpg", "jpeg", "webp", "gif"]) {
      const cand = path.join(itemDir, `desktop.${ext}`);
      if (fs.existsSync(cand)) {
        desktopImagePath = normalizePosix(cand);
        break;
      }
    }
  }
  const notesFile =
    coerceString(obj.notesFile, "").trim() ||
    (itemDir ? normalizePosix(path.join(itemDir, "notes.md")) : "");

  if (!desktopImagePath || !notesFile) return null;

  const candidate = {
    id,
    title: coerceString(obj.title, id).trim() || id,
    sourceUrl: coerceString(obj.sourceUrl, ""),
    sourceHostname: coerceString(obj.sourceHostname, "captura-local") || "captura-local",
    category,
    register: coerceRegister(obj.register),
    tone,
    density: coerceDensity(obj.density),
    curatedBy: coerceCuratedBy(obj.curatedBy),
    sourceType: coerceSourceType(obj.sourceType),
    industries: coerceStringList(obj.industries, true),
    tags: coerceStringList(obj.tags, true),
    layoutAnatomy:
      coerceString(obj.layoutAnatomy, "").trim() ||
      `Referencia visual (${category}, tono ${tone}).`,
    whyItWorks: coerceStringList(obj.whyItWorks, false),
    avoidCopying: coerceStringList(obj.avoidCopying, false),
    userNotes: coerceString(obj.userNotes, "").trim(),
    metrics: normalizeMetrics(obj.metrics, tone),
    desktopImagePath,
    mobileImagePath:
      typeof obj.mobileImagePath === "string" && obj.mobileImagePath.trim()
        ? obj.mobileImagePath.trim()
        : null,
    notesFile,
    skeletonHtmlPath:
      typeof obj.skeletonHtmlPath === "string" && obj.skeletonHtmlPath.trim()
        ? obj.skeletonHtmlPath.trim()
        : null,
    designTokensPath:
      typeof obj.designTokensPath === "string" && obj.designTokensPath.trim()
        ? obj.designTokensPath.trim()
        : null,
    sectionImagePaths: coerceStringList(obj.sectionImagePaths, false),
    createdAt: coerceString(obj.createdAt, now) || now,
    updatedAt: coerceString(obj.updatedAt, now) || now,
    usageCount: Math.max(0, Math.round(coerceFiniteNumber(obj.usageCount, 0))),
    lastUsedAt:
      typeof obj.lastUsedAt === "string" && obj.lastUsedAt.trim() ? obj.lastUsedAt.trim() : null
  };

  const reparsed = DesignReferenceEntrySchema.safeParse(candidate);
  if (!reparsed.success) return null;
  return { entry: reparsed.data, normalized: true };
}
