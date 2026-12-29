import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import {
  DEFAULT_REFERENCE_METRICS,
  DesignReferenceEntry,
  PrototypeMeta,
  ReferenceCategory,
  ReferenceTone,
  UploadReferenceInput
} from "@riquex/shared";
import type { ReferenceWriter } from "./writer.js";
import { normalizePosix } from "../storage/paths.js";
import { buildNotesMarkdown, slugify } from "./notes.js";
import { captureLocalPreviewScreenshot } from "../browser/capture.js";

export async function saveFromUpload(store: ReferenceWriter, input: UploadReferenceInput): Promise<DesignReferenceEntry> {
  await store.ensureDirs();
  const match = input.imageDataUrl.match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,(.+)$/i);
  if (!match) {
    throw new Error("Formato de imagen inválido (usa PNG, JPG o WebP).");
  }
  const ext = match[1].toLowerCase() === "jpeg" ? "jpg" : match[1].toLowerCase();
  const buf = Buffer.from(match[2], "base64");
  if (buf.length === 0 || buf.length > 15 * 1024 * 1024) {
    throw new Error("La imagen está vacía o supera los 15 MB.");
  }

  const hostSlug = slugify(input.sourceHostname || input.title, 24);
  const id = `${hostSlug}--${input.category}--${crypto.randomBytes(3).toString("hex")}`;
  const itemDir = path.join(store.itemsDir, id);
  await fsp.mkdir(itemDir, { recursive: true });

  const desktopDst = path.join(itemDir, `desktop.${ext}`);
  await fsp.writeFile(desktopDst, buf);

  const now = new Date().toISOString();
  const notesFile = path.join(itemDir, "notes.md");

  const entry: DesignReferenceEntry = {
    id,
    title: input.title.trim(),
    sourceUrl: input.sourceUrl.trim(),
    sourceHostname: input.sourceHostname.trim() || "captura-local",
    category: input.category,
    register: input.register,
    tone: input.tone,
    density: input.density,
    curatedBy: input.curatedBy ?? "user",
    sourceType: "upload",
    industries: Array.from(
      new Set(input.industries.map((s) => s.trim().toLowerCase()).filter(Boolean))
    ),
    tags: Array.from(
      new Set([input.tone, ...input.tags].map((s) => s.trim().toLowerCase()).filter(Boolean))
    ),
    layoutAnatomy:
      input.layoutAnatomy.trim() ||
      `Referencia visual (${input.category}, tono ${input.tone}) subida desde captura local.`,
    whyItWorks:
      input.whyItWorks.length > 0
        ? input.whyItWorks.map((s) => s.trim()).filter(Boolean)
        : [
            input.userNotes.trim() ||
              "Captura guardada como referencia visual directa de composición, tipografía y color"
          ],
    avoidCopying:
      input.avoidCopying.length > 0
        ? input.avoidCopying.map((s) => s.trim()).filter(Boolean)
        : ["Adaptar marca, copy e imágenes al contexto del nuevo proyecto"],
    userNotes: input.userNotes.trim(),
    metrics: { ...DEFAULT_REFERENCE_METRICS, sectionTone: input.tone },
    desktopImagePath: normalizePosix(desktopDst),
    mobileImagePath: null,
    notesFile: normalizePosix(notesFile),
    skeletonHtmlPath: null,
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
  await store.writeIndex([entry, ...existing.filter((e) => e.id !== entry.id)]);
  return entry;
}

export async function saveFromPrototype(store: ReferenceWriter, params: {
  proto: PrototypeMeta;
  previewUrl: string;
  html: string;
  title?: string;
  category?: ReferenceCategory;
  tone?: ReferenceTone;
}): Promise<DesignReferenceEntry> {
  await store.ensureDirs();
  const category = params.category ?? (params.proto.interactive === false ? "full-page" : "hero");
  const slug = slugify(params.proto.id, 24);
  const id = `canvas-${slug}--${category}--${crypto.randomBytes(3).toString("hex")}`;
  const itemDir = path.join(store.itemsDir, id);
  await fsp.mkdir(itemDir, { recursive: true });

  const desktopDst = path.join(itemDir, "desktop.jpg");
  const shot = await captureLocalPreviewScreenshot({
    url: params.previewUrl,
    outPath: desktopDst,
    width: params.proto.width,
    height: params.proto.height,
    fullPage: params.proto.interactive === false
  });

  const skelFile = path.join(itemDir, "skeleton.html");
  await fsp.writeFile(skelFile, params.html.slice(0, 12000) + "\n", "utf-8");

  const now = new Date().toISOString();
  const notesFile = path.join(itemDir, "notes.md");
  const tone = params.tone ?? "dark";

  const entry: DesignReferenceEntry = {
    id,
    title: (params.title || params.proto.title).trim(),
    sourceUrl: "",
    sourceHostname: "riquex-canvas",
    category,
    register: "brand",
    tone,
    density: "balanced",
    curatedBy: "user",
    sourceType: "canvas-frame",
    industries: [],
    tags: ["canvas-frame", params.proto.viewport, tone],
    layoutAnatomy: `Frame del Canvas "${params.proto.title}" (${shot.width}×${shot.height}px) con código fuente HTML+Tailwind incluido en skeleton.html.`,
    whyItWorks: ["Diseño aprobado del propio Canvas guardado para reutilizar su estructura y estilo"],
    avoidCopying: ["Adaptar copy y contenido al nuevo proyecto"],
    userNotes: params.proto.description || "",
    metrics: {
      ...DEFAULT_REFERENCE_METRICS,
      width: shot.width,
      height: shot.height,
      sectionTone: tone
    },
    desktopImagePath: normalizePosix(desktopDst),
    mobileImagePath: null,
    notesFile: normalizePosix(notesFile),
    skeletonHtmlPath: normalizePosix(skelFile),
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
  await store.writeIndex([entry, ...existing.filter((e) => e.id !== entry.id)]);
  return entry;
}
