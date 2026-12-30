import fs from "node:fs/promises";
import path from "node:path";
import {
  CanvasSettings, CanvasSettingsSchema, CreatePrototypeInput, DEFAULT_CANVAS_SETTINGS,
  PrototypeMeta, PrototypeMetaSchema, VIEWPORT_DIMENSIONS
} from "@riquex/shared";
import { CommentStore } from "./storage/comments.js";
import { slugify, detectPrototypeMetaFromHtml } from "./storage/html.js";
import { buildSkeletonHtml } from "./storage/skeleton.js";

export { detectPrototypeMetaFromHtml, detectInteractiveFromHtml, type DetectedHtmlMeta } from "./storage/html.js";
export { buildSkeletonHtml } from "./storage/skeleton.js";

export class CanvasStore {
  readonly workspaceDir: string;
  readonly prototypesDir: string;
  readonly canvasDir: string;
  readonly capturesDir: string;
  readonly commentsFile: string;
  readonly settingsFile: string;
  private readonly comments: CommentStore;
  private metaInitLock: Promise<void> = Promise.resolve();

  constructor(workspaceDir: string) {
    this.workspaceDir = workspaceDir;
    this.prototypesDir = path.join(workspaceDir, "prototypes");
    this.canvasDir = path.join(workspaceDir, ".canvas");
    this.capturesDir = path.join(this.canvasDir, "captures");
    this.commentsFile = path.join(this.canvasDir, "comments.json");
    this.comments = new CommentStore(this.canvasDir, this.commentsFile, id => this.getPrototype(id));
    this.settingsFile = path.join(this.canvasDir, "settings.json");
  }

  async init(): Promise<void> {
    await fs.mkdir(this.prototypesDir, { recursive: true });
    await fs.mkdir(this.capturesDir, { recursive: true });
    await fs.mkdir(path.dirname(this.settingsFile), { recursive: true });
    try {
      await fs.access(this.commentsFile);
    } catch {
      await fs.writeFile(this.commentsFile, "[]\n", "utf-8");
    }
    try {
      await fs.access(this.settingsFile);
    } catch {
      await this.saveSettings(DEFAULT_CANVAS_SETTINGS);
    }
  }

  private async saveSettings(settings: CanvasSettings) {
    await fs.mkdir(path.dirname(this.settingsFile), { recursive: true });
    await fs.writeFile(this.settingsFile, JSON.stringify(settings, null, 2) + "\n", "utf-8");
  }

  async readSettings(): Promise<CanvasSettings> {
    try {
      const raw = JSON.parse(await fs.readFile(this.settingsFile, "utf-8"));
      // Older files always saved true, even when the user never opted in.
      if (raw.version !== DEFAULT_CANVAS_SETTINGS.version) {
        raw.autoRun = false;
        raw.version = DEFAULT_CANVAS_SETTINGS.version;
      }
      const parsed = CanvasSettingsSchema.safeParse(raw);
      return parsed.success ? parsed.data : { ...DEFAULT_CANVAS_SETTINGS };
    } catch {
      return { ...DEFAULT_CANVAS_SETTINGS };
    }
  }

  async updateSettings(patch: Partial<CanvasSettings>): Promise<CanvasSettings> {
    const current = await this.readSettings();
    const merged: Record<string, unknown> = { ...current };
    if (typeof patch.accentHue === "number" && Number.isFinite(patch.accentHue)) {
      merged.accentHue = ((Math.round(patch.accentHue) % 360) + 360) % 360;
    }
    if (typeof patch.accentIntensity === "number" && Number.isFinite(patch.accentIntensity)) {
      merged.accentIntensity = Math.max(0, Math.min(100, Math.round(patch.accentIntensity)));
    }
    if (typeof patch.autoRun === "boolean") {
      merged.autoRun = patch.autoRun;
    }
    if (typeof patch.translucentUI === "boolean") merged.translucentUI = patch.translucentUI;
    if (typeof patch.developerMode === "boolean") merged.developerMode = patch.developerMode;
    if (typeof patch.jelly === "number") merged.jelly = patch.jelly;
    if (patch.reviewMode) merged.reviewMode = patch.reviewMode;
    if (typeof patch.directMode === "boolean") merged.directMode = patch.directMode;
    if (typeof patch.saveTokens === "boolean") merged.saveTokens = patch.saveTokens;
    if (typeof patch.showNeko === "boolean") merged.showNeko = patch.showNeko;
    if (patch.nekoLevel) merged.nekoLevel = patch.nekoLevel;
    if (typeof patch.showPins === "boolean") {
      merged.showPins = patch.showPins;
    }
    const next = CanvasSettingsSchema.parse(merged);
    await this.saveSettings(next);
    return next;
  }

  prototypeDir(id: string): string {
    return path.join(this.prototypesDir, id);
  }

  prototypeHtmlPath(id: string): string {
    return path.join(this.prototypeDir(id), "index.html");
  }

  prototypeMetaPath(id: string): string {
    return path.join(this.prototypeDir(id), "prototype.json");
  }

  async listPrototypes(): Promise<PrototypeMeta[]> {
    await fs.mkdir(this.prototypesDir, { recursive: true });
    const entries = await fs.readdir(this.prototypesDir, { withFileTypes: true });
    const list: PrototypeMeta[] = [];

    const dirs = entries.filter(entry => entry.isDirectory());
    for (let i = 0; i < dirs.length; i += 8) {
      const batch = await Promise.all(dirs.slice(i, i + 8).map(entry => this.getPrototype(entry.name)));
      for (const meta of batch) if (meta) list.push(meta);
    }
    return list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async getPrototype(
    id: string,
    fallbackConversationId?: string | null,
    fallbackDefaults?: { viewport?: "desktop" | "tablet" | "mobile"; interactive?: boolean }
  ): Promise<PrototypeMeta | null> {
    const dir = this.prototypeDir(id);
    const metaPath = this.prototypeMetaPath(id);
    try {
      const raw = await fs.readFile(metaPath, "utf-8");
      return PrototypeMetaSchema.parse(JSON.parse(raw));
    } catch {
      let release!: () => void;
      const prevLock = this.metaInitLock;
      this.metaInitLock = new Promise<void>((res) => {
        release = res;
      });
      await prevLock;
      try {
        // Re-check after acquiring lock in case a parallel call created prototype.json
        try {
          const raw = await fs.readFile(metaPath, "utf-8");
          return PrototypeMetaSchema.parse(JSON.parse(raw));
        } catch {
          // proceed to initialize from index.html
        }

        const htmlPath = path.join(dir, "index.html");
        const htmlContent = await fs.readFile(htmlPath, "utf-8");
        const detected = detectPrototypeMetaFromHtml(htmlContent);
        const viewport = detected.viewport ?? fallbackDefaults?.viewport ?? "desktop";
        const presetDims =
          viewport !== "custom"
            ? VIEWPORT_DIMENSIONS[viewport]
            : { width: 1200, height: 780 };
        const width = detected.width ?? presetDims.width;
        const height = detected.height ?? presetDims.height;

        const existing = await this.listPrototypesRaw(id);
        const scopedExisting = fallbackConversationId
          ? existing.filter((p) => p.linkedConversationId === fallbackConversationId)
          : existing;
        const layoutPool = scopedExisting.length > 0 ? scopedExisting : existing;
        const maxRight = layoutPool.reduce((acc, p) => Math.max(acc, p.x + p.width), 0);
        const x = layoutPool.length === 0 ? 80 : maxRight + 100;
        const y = layoutPool.length > 0 ? layoutPool[0].y : 80;
        const now = new Date().toISOString();
        const slugTitle = id
          .replace(/[-_]+/g, " ")
          .replace(/\b\w/g, (c) => c.toUpperCase());
        const title = detected.explicitTitle || detected.htmlTitle || slugTitle;
        const fallback: PrototypeMeta = {
          id,
          title,
          x,
          y,
          width,
          height,
          viewport,
          interactive: detected.interactive ?? fallbackDefaults?.interactive ?? true,
          linkedConversationId: fallbackConversationId ?? null,
          generationStatus: "ready",
          createdAt: now,
          updatedAt: now
        };
        await fs.writeFile(metaPath, JSON.stringify(fallback, null, 2) + "\n", "utf-8");
        return fallback;
      } catch {
        return null;
      } finally {
        release();
      }
    }
  }

  private async listPrototypesRaw(excludeId?: string): Promise<PrototypeMeta[]> {
    try {
      const entries = await fs.readdir(this.prototypesDir, { withFileTypes: true });
      const list: PrototypeMeta[] = [];
      for (const entry of entries) {
        if (!entry.isDirectory() || entry.name === excludeId) continue;
        try {
          const raw = await fs.readFile(this.prototypeMetaPath(entry.name), "utf-8");
          list.push(PrototypeMetaSchema.parse(JSON.parse(raw)));
        } catch {
          // ignore uninitialized folders
        }
      }
      return list;
    } catch {
      return [];
    }
  }

  async createPrototype(input: CreatePrototypeInput): Promise<PrototypeMeta> {
    const existing = await this.listPrototypes();
    let id = input.id ? slugify(input.id) : slugify(input.title);
    const ids = new Set(existing.map((p) => p.id));
    if (ids.has(id)) {
      let suffix = 2;
      while (ids.has(`${id}-v${suffix}`)) suffix++;
      id = `${id}-v${suffix}`;
    }

    const presetDims =
      input.viewport !== "custom"
        ? VIEWPORT_DIMENSIONS[input.viewport]
        : { width: 1200, height: 780 };
    const width = input.width ?? presetDims.width;
    const height = input.height ?? presetDims.height;

    const maxRight = existing.reduce((acc, p) => Math.max(acc, p.x + p.width), 0);
    const x = input.x ?? (existing.length === 0 ? 80 : maxRight + 100);
    const y = input.y ?? 80;

    const now = new Date().toISOString();
    const meta: PrototypeMeta = {
      id,
      title: input.title,
      description: input.description,
      x,
      y,
      width,
      height,
      viewport: input.viewport,
      interactive: input.interactive ?? true,
      linkedConversationId: input.linkedConversationId ?? null,
      generationStatus: input.generationStatus ?? "ready",
      generationKind: input.generationKind,
      requirements: input.requirements,
      generationLabel: input.generationLabel,
      createdAt: now,
      updatedAt: now
    };

    const dir = this.prototypeDir(id);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(this.prototypeMetaPath(id), JSON.stringify(meta, null, 2) + "\n", "utf-8");
    const settings = input.html?.trim() ? null : await this.readSettings();
    await fs.writeFile(
      this.prototypeHtmlPath(id),
      input.html?.trim()
        ? input.html
        : buildSkeletonHtml(meta.title, {
            viewport: meta.viewport,
            subtitle: input.generationLabel,
            accentHue: settings?.accentHue,
            accentIntensity: settings?.accentIntensity
          }),
      "utf-8"
    );
    return meta;
  }

  async updatePrototype(
    id: string,
    patch: Partial<
      Pick<
        PrototypeMeta,
        | "title"
        | "description"
        | "x"
        | "y"
        | "width"
        | "height"
        | "viewport"
        | "interactive"
        | "requirements"
        | "linkedConversationId"
        | "generationStatus"
        | "generationKind"
        | "generationLabel"
      >
    >
  ): Promise<PrototypeMeta | null> {
    const current = await this.getPrototype(id);
    if (!current) return null;
    const isBecomingReady = patch.generationStatus === "ready";
    const updated: PrototypeMeta = {
      ...current,
      ...patch,
      ...(isBecomingReady && !("generationKind" in patch) ? { generationKind: undefined } : {}),
      ...(isBecomingReady && !("generationLabel" in patch) ? { generationLabel: undefined } : {}),
      updatedAt: new Date().toISOString()
    };
    await fs.writeFile(this.prototypeMetaPath(id), JSON.stringify(updated, null, 2) + "\n", "utf-8");
    return updated;
  }

  async updatePrototypeHtml(
    id: string,
    html: string,
    metaPatch?: Partial<
      Pick<
        PrototypeMeta,
        | "title"
        | "description"
        | "viewport"
        | "width"
        | "height"
        | "interactive"
        | "requirements"
        | "linkedConversationId"
        | "generationStatus"
        | "generationKind"
        | "generationLabel"
      >
    >
  ): Promise<PrototypeMeta | null> {
    const current = await this.getPrototype(id);
    if (!current) return null;
    await fs.writeFile(this.prototypeHtmlPath(id), html, "utf-8");
    const nextStatus = metaPatch?.generationStatus ?? "ready";
    return this.updatePrototype(id, {
      ...(metaPatch ?? {}),
      generationStatus: nextStatus,
      generationKind: nextStatus === "ready" ? undefined : metaPatch?.generationKind,
      generationLabel: nextStatus === "ready" ? undefined : metaPatch?.generationLabel
    });
  }

  async duplicatePrototype(sourceId: string, newTitle?: string): Promise<PrototypeMeta | null> {
    const source = await this.getPrototype(sourceId);
    if (!source) return null;
    const html = await fs.readFile(this.prototypeHtmlPath(sourceId), "utf-8").catch(() => "");
    const created = await this.createPrototype({
      title: newTitle || `${source.title} (Copy)`,
      description: source.description,
      html,
      viewport: source.viewport,
      interactive: source.interactive,
      requirements: source.requirements,
      width: source.width,
      height: source.height,
      x: source.x + source.width + 80,
      y: source.y,
      linkedConversationId: source.linkedConversationId
    });
    const srcAssets = path.join(this.prototypeDir(sourceId), "assets");
    const dstAssets = path.join(this.prototypeDir(created.id), "assets");
    try {
      await fs.access(srcAssets);
      await fs.cp(srcAssets, dstAssets, { recursive: true, force: true });
    } catch {
      // no assets folder
    }
    return created;
  }

  async deletePrototype(id: string): Promise<boolean> {
    const result = await this.deletePrototypes([id]);
    return result.deleted.length === 1 && !result.commentsPending;
  }

  async deletePrototypes(ids: string[]) {
    if (!ids.length || ids.some(id => !/^[a-z0-9_-]+$/i.test(id))) {
      throw new Error("Identificador de frame inválido");
    }
    const unique = [...new Set(ids)];
    const deleted = new Set<string>();
    const failed: string[] = [];
    // The comments file is shared. Independent read-modify-writes would
    // restore comments removed by another deletion in this batch.
    const comments = await this.listComments();
    for (let i = 0; i < unique.length; i += 8) {
      await Promise.all(unique.slice(i, i + 8).map(async id => {
        try {
          await fs.rm(this.prototypeDir(id), { recursive: true, force: true });
          deleted.add(id);
        } catch {
          failed.push(id);
        }
      }));
    }
    const remaining = comments.filter(c => !c.prototypeId || !deleted.has(c.prototypeId));
    let commentsPending = false;
    if (remaining.length !== comments.length) {
      try { await this.comments.saveComments(remaining); }
      catch { commentsPending = true; }
    }
    return { deleted: [...deleted], failed, commentsPending };
  }

  listComments(...args: Parameters<CommentStore["listComments"]>) {
    return this.comments.listComments(...args);
  }
  getComment(...args: Parameters<CommentStore["getComment"]>) {
    return this.comments.getComment(...args);
  }
  createComment(...args: Parameters<CommentStore["createComment"]>) {
    return this.comments.createComment(...args);
  }
  updateComment(...args: Parameters<CommentStore["updateComment"]>) {
    return this.comments.updateComment(...args);
  }
  dispatchComments(...args: Parameters<CommentStore["dispatchComments"]>) {
    return this.comments.dispatchComments(...args);
  }
  rollbackCommentDispatch(...args: Parameters<CommentStore["rollbackCommentDispatch"]>) {
    return this.comments.rollbackCommentDispatch(...args);
  }
  resolveActiveCommentsForPrototype(...args: Parameters<CommentStore["resolveActiveCommentsForPrototype"]>) {
    return this.comments.resolveActiveCommentsForPrototype(...args);
  }
  resolveCommentsByFilter(...args: Parameters<CommentStore["resolveCommentsByFilter"]>) {
    return this.comments.resolveCommentsByFilter(...args);
  }
  deleteComment(...args: Parameters<CommentStore["deleteComment"]>) {
    return this.comments.deleteComment(...args);
  }
}
