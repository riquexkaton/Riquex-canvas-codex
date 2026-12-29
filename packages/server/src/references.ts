import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  DesignReferenceEntry,
  ExtractUrlInput,
  PageDesignTokens,
  PageDesignTokensSchema,
  ReferencesConfig,
  ReferencesConfigSchema,
  SaveFullPageReferenceInput,
  SaveReferenceInput,
  SearchReferencesInput,
  UpdateReferenceInput,
  UploadReferenceInput
} from "@riquex/shared";
import chokidar, { type FSWatcher } from "chokidar";
import { parseReferenceEntryResilient } from "./references/metadata.js";
import { buildNotesMarkdown } from "./references/notes.js";
import { searchReferences, matchForPrompt } from "./references/search.js";
import { getExtraction, extractFromUrl } from "./references/extract.js";
import type { ReferenceWriter } from "./references/writer.js";
import { saveFromExtraction } from "./references/save-section.js";
import { saveFullPageFromExtraction } from "./references/save-page.js";
import { saveFromUpload, saveFromPrototype } from "./references/save-assets.js";

export interface ReferenceWatchChange {
  updatedIds: string[];
  deletedIds: string[];
  configChanged?: boolean;
}

interface ReferenceIndexFile {
  version: 1;
  updatedAt: string;
  entries: DesignReferenceEntry[];
}

export class ReferenceLibraryRegistry {
  readonly rootDir: string;
  readonly itemsDir: string;
  readonly stagingDir: string;
  readonly indexFile: string;
  readonly configFile: string;
  private watcher: FSWatcher | null = null;
  private suppressedMeta = new Map<string, number>();
  private suppressedConfigUntil = 0;
  private pendingItemTimers = new Map<string, NodeJS.Timeout>();
  private pendingItemChanges = new Map<string, Set<string>>();

  constructor(customRootDir?: string) {
    const home = process.env.USERPROFILE || process.env.HOME || os.homedir();
    this.rootDir =
      customRootDir ||
      process.env.RIQUEX_REFERENCES_DIR ||
      path.join(home, ".riquex-canvas-codex", "references");
    this.itemsDir = path.join(this.rootDir, "items");
    this.stagingDir = path.join(this.rootDir, "_staging");
    this.indexFile = path.join(this.rootDir, "index.json");
    this.configFile = path.join(this.rootDir, "config.json");
  }

  private suppressWatcherFor(id: string, ms = 1200): void {
    this.suppressedMeta.set(id, Date.now() + ms);
  }

  private isWatcherSuppressed(id: string): boolean {
    const until = this.suppressedMeta.get(id);
    if (!until) return false;
    if (Date.now() > until) {
      this.suppressedMeta.delete(id);
      return false;
    }
    return true;
  }

  private async readTokensForEntry(entry: DesignReferenceEntry): Promise<PageDesignTokens | null> {
    if (!entry.designTokensPath || !fs.existsSync(entry.designTokensPath)) return null;
    try {
      const tRaw = await fsp.readFile(entry.designTokensPath, "utf-8");
      const tParsed = PageDesignTokensSchema.safeParse(tRaw ? JSON.parse(tRaw) : null);
      return tParsed.success ? tParsed.data : null;
    } catch {
      return null;
    }
  }

  private async readJsonWithRetry(filePath: string, retries = 2): Promise<unknown | null> {
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const raw = await fsp.readFile(filePath, "utf-8");
        if (raw.trim()) return JSON.parse(raw);
      } catch {
        // retry on transient partial write
      }
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 100));
      }
    }
    return null;
  }

  private async refreshItemFromDisk(
    itemId: string,
    opts?: { forceBumpUpdatedAt?: boolean }
  ): Promise<DesignReferenceEntry | null> {
    const itemDir = path.join(this.itemsDir, path.basename(itemId));
    const metaPath = path.join(itemDir, "meta.json");
    if (!fs.existsSync(metaPath)) return null;

    const rawObj = await this.readJsonWithRetry(metaPath);
    if (!rawObj) return null;

    const parsed = parseReferenceEntryResilient(rawObj, itemDir);
    if (!parsed) return null;

    const entry = parsed.entry;
    const prevUpdatedAt = entry.updatedAt;
    const prevTs = Date.parse(prevUpdatedAt);
    const shouldBump =
      opts?.forceBumpUpdatedAt === true ||
      !Number.isFinite(prevTs) ||
      Date.now() - prevTs > 1500;

    if (shouldBump) {
      entry.updatedAt = new Date().toISOString();
    }

    if (parsed.normalized || entry.updatedAt !== prevUpdatedAt) {
      this.suppressWatcherFor(itemId, 1200);
      await fsp
        .writeFile(metaPath, JSON.stringify(entry, null, 2) + "\n", "utf-8")
        .catch(() => {});
    }

    const tokens = await this.readTokensForEntry(entry);
    const notesMd = buildNotesMarkdown(entry, tokens);
    await fsp.writeFile(entry.notesFile, notesMd, "utf-8").catch(() => {});
    return entry;
  }

  /**
   * Watches ~/.riquex-canvas/references/ so native edit_file curation, asset updates,
   * config edits, or external deletions immediately regenerate notes.md + index.json
   * and push realtime updates to the Canvas UI.
   */
  startWatcher(onUpdated: (change: ReferenceWatchChange) => void): void {
    if (this.watcher) return;
    fs.mkdirSync(this.itemsDir, { recursive: true });

    const stagingResolved = path.resolve(this.stagingDir);
    const indexResolved = path.resolve(this.indexFile);
    const configResolved = path.resolve(this.configFile);
    const itemsResolved = path.resolve(this.itemsDir);

    this.watcher = chokidar.watch(this.rootDir, {
      ignoreInitial: true,
      depth: 3,
      awaitWriteFinish: { stabilityThreshold: 80, pollInterval: 30 },
      ignored: (filePath: string) => {
        const resolved = path.resolve(filePath);
        if (resolved === stagingResolved || resolved.startsWith(stagingResolved + path.sep)) {
          return true;
        }
        if (resolved === indexResolved) return true;
        if (path.basename(resolved).toLowerCase() === "notes.md") return true;
        return false;
      }
    });

    const scheduleItemFlush = (itemId: string, changeKind: string) => {
      const kinds = this.pendingItemChanges.get(itemId) ?? new Set<string>();
      kinds.add(changeKind);
      this.pendingItemChanges.set(itemId, kinds);

      const existing = this.pendingItemTimers.get(itemId);
      if (existing) clearTimeout(existing);

      this.pendingItemTimers.set(
        itemId,
        setTimeout(async () => {
          this.pendingItemTimers.delete(itemId);
          const pending = this.pendingItemChanges.get(itemId);
          this.pendingItemChanges.delete(itemId);
          if (!pending || pending.size === 0) return;

          const itemDir = path.join(this.itemsDir, path.basename(itemId));
          const metaExists = fs.existsSync(path.join(itemDir, "meta.json"));

          if (!metaExists) {
            await this.rebuildIndex();
            onUpdated({ updatedIds: [], deletedIds: [itemId] });
            return;
          }

          const refreshed = await this.refreshItemFromDisk(itemId, {
            forceBumpUpdatedAt: true
          });
          if (!refreshed) return;
          await this.rebuildIndex();
          onUpdated({ updatedIds: [itemId], deletedIds: [] });
        }, 60)
      );
    };

    const handlePathEvent = (eventName: string, filePath: string) => {
      const resolved = path.resolve(filePath);
      if (resolved === configResolved) {
        if (Date.now() < this.suppressedConfigUntil) return;
        onUpdated({ updatedIds: [], deletedIds: [], configChanged: true });
        return;
      }

      const relToItems = path.relative(itemsResolved, resolved);
      if (!relToItems || relToItems.startsWith("..")) return;
      const segments = relToItems.split(path.sep);
      const itemId = segments[0];
      if (!itemId) return;

      if (this.isWatcherSuppressed(itemId)) return;

      if (eventName === "unlinkDir" && segments.length === 1) {
        scheduleItemFlush(itemId, "delete");
        return;
      }

      const fileName = (segments[segments.length - 1] || "").toLowerCase();
      if (eventName === "unlink" && fileName === "meta.json") {
        scheduleItemFlush(itemId, "delete");
        return;
      }

      if (
        fileName === "meta.json" ||
        fileName === "design-tokens.json" ||
        fileName === "skeleton.html" ||
        /\.(png|jpe?g|webp|gif)$/i.test(fileName)
      ) {
        scheduleItemFlush(itemId, fileName);
      }
    };

    this.watcher.on("change", (p) => handlePathEvent("change", p));
    this.watcher.on("add", (p) => handlePathEvent("add", p));
    this.watcher.on("unlink", (p) => handlePathEvent("unlink", p));
    this.watcher.on("unlinkDir", (p) => handlePathEvent("unlinkDir", p));
  }

  async stopWatcher(): Promise<void> {
    for (const timer of this.pendingItemTimers.values()) {
      clearTimeout(timer);
    }
    this.pendingItemTimers.clear();
    this.pendingItemChanges.clear();
    if (this.watcher) {
      await this.watcher.close();
      this.watcher = null;
    }
  }

  async syncFromDisk(targetIds?: string[]): Promise<DesignReferenceEntry[]> {
    await this.ensureDirs();
    if (targetIds && targetIds.length > 0) {
      for (const id of targetIds) {
        await this.refreshItemFromDisk(id, { forceBumpUpdatedAt: false });
      }
    }
    return this.rebuildIndex();
  }

  async ensureDirs(): Promise<void> {
    await fsp.mkdir(this.itemsDir, { recursive: true });
    await fsp.mkdir(this.stagingDir, { recursive: true });
  }

  async readConfig(): Promise<ReferencesConfig> {
    try {
      const raw = await fsp.readFile(this.configFile, "utf-8");
      const parsed = ReferencesConfigSchema.safeParse(JSON.parse(raw));
      if (parsed.success) return parsed.data;
    } catch {
      // default config
    }
    return { useCuratedReferences: false };
  }

  async updateConfig(patch: Partial<ReferencesConfig>): Promise<ReferencesConfig> {
    await this.ensureDirs();
    const current = await this.readConfig();
    const next: ReferencesConfig = {
      useCuratedReferences:
        typeof patch.useCuratedReferences === "boolean"
          ? patch.useCuratedReferences
          : current.useCuratedReferences
    };
    this.suppressedConfigUntil = Date.now() + 1000;
    await fsp.writeFile(this.configFile, JSON.stringify(next, null, 2) + "\n", "utf-8");
    return next;
  }

  private async readIndex(): Promise<DesignReferenceEntry[]> {
    await this.ensureDirs();
    try {
      if (fs.existsSync(this.indexFile)) {
        const raw = await fsp.readFile(this.indexFile, "utf-8");
        const parsed = JSON.parse(raw) as Partial<ReferenceIndexFile>;
        if (Array.isArray(parsed?.entries)) {
          return parsed.entries
            .map((e) => parseReferenceEntryResilient(e))
            .filter((r): r is NonNullable<typeof r> => Boolean(r))
            .map((r) => r.entry);
        }
      }
    } catch {
      // rebuild from disk below
    }
    return this.rebuildIndex();
  }

  private async writeIndex(entries: DesignReferenceEntry[]): Promise<void> {
    await this.ensureDirs();
    const payload: ReferenceIndexFile = {
      version: 1,
      updatedAt: new Date().toISOString(),
      entries
    };
    await fsp.writeFile(this.indexFile, JSON.stringify(payload, null, 2) + "\n", "utf-8");
  }

  async rebuildIndex(): Promise<DesignReferenceEntry[]> {
    await this.ensureDirs();
    const entries: DesignReferenceEntry[] = [];
    const dirs = await fsp.readdir(this.itemsDir, { withFileTypes: true });
    for (const d of dirs) {
      if (!d.isDirectory()) continue;
      const itemDir = path.join(this.itemsDir, d.name);
      const metaPath = path.join(itemDir, "meta.json");
      try {
        if (!fs.existsSync(metaPath)) continue;
        const raw = await fsp.readFile(metaPath, "utf-8");
        const parsed = parseReferenceEntryResilient(JSON.parse(raw), itemDir);
        if (parsed) {
          entries.push(parsed.entry);
          if (parsed.normalized) {
            this.suppressWatcherFor(parsed.entry.id, 1000);
            await fsp
              .writeFile(metaPath, JSON.stringify(parsed.entry, null, 2) + "\n", "utf-8")
              .catch(() => {});
          }
        }
      } catch {
        // skip corrupted entry
      }
    }
    entries.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    await this.writeIndex(entries);
    return entries;
  }

  private get writer(): ReferenceWriter {
    return {
      itemsDir: this.itemsDir,
      ensureDirs: () => this.ensureDirs(),
      getExtraction: id => this.getExtraction(id),
      suppressWatcherFor: id => this.suppressWatcherFor(id),
      readIndex: () => this.readIndex(),
      writeIndex: entries => this.writeIndex(entries)
    };
  }

  async extractFromUrl(input: ExtractUrlInput) {
    await this.ensureDirs();
    return extractFromUrl(this.stagingDir, input);
  }

  getExtraction(id: string) {
    return getExtraction(this.stagingDir, id);
  }

  saveFromExtraction(input: SaveReferenceInput) {
    return saveFromExtraction(this.writer, input);
  }

  saveFullPageFromExtraction(input: SaveFullPageReferenceInput) {
    return saveFullPageFromExtraction(this.writer, input);
  }

  saveFromUpload(input: UploadReferenceInput) {
    return saveFromUpload(this.writer, input);
  }

  saveFromPrototype(params: Parameters<typeof saveFromPrototype>[1]) {
    return saveFromPrototype(this.writer, params);
  }

  async searchReferences(input: SearchReferencesInput) {
    return searchReferences(await this.readIndex(), input);
  }

  async matchForPrompt(params: Parameters<typeof matchForPrompt>[1]) {
    return matchForPrompt(await this.readIndex(), params);
  }

  async updateReference(
    id: string,
    patch: UpdateReferenceInput
  ): Promise<DesignReferenceEntry | null> {
    const entries = await this.readIndex();
    const current = entries.find((e) => e.id === id);
    if (!current) return null;

    const now = new Date().toISOString();
    const updated: DesignReferenceEntry = {
      ...current,
      title: patch.title !== undefined ? patch.title.trim() : current.title,
      category: patch.category ?? current.category,
      register: patch.register ?? current.register,
      tone: patch.tone ?? current.tone,
      density: patch.density ?? current.density,
      curatedBy: patch.curatedBy ?? "user",
      industries:
        patch.industries !== undefined
          ? Array.from(new Set(patch.industries.map((s) => s.trim().toLowerCase()).filter(Boolean)))
          : current.industries,
      tags:
        patch.tags !== undefined
          ? Array.from(new Set(patch.tags.map((s) => s.trim().toLowerCase()).filter(Boolean)))
          : current.tags,
      layoutAnatomy:
        patch.layoutAnatomy !== undefined ? patch.layoutAnatomy.trim() : current.layoutAnatomy,
      whyItWorks:
        patch.whyItWorks !== undefined
          ? patch.whyItWorks.map((s) => s.trim()).filter(Boolean)
          : current.whyItWorks,
      avoidCopying:
        patch.avoidCopying !== undefined
          ? patch.avoidCopying.map((s) => s.trim()).filter(Boolean)
          : current.avoidCopying,
      userNotes: patch.userNotes !== undefined ? patch.userNotes.trim() : current.userNotes,
      updatedAt: now
    };

    const itemDir = path.join(this.itemsDir, path.basename(id));
    let tokens: PageDesignTokens | null = null;
    if (updated.designTokensPath && fs.existsSync(updated.designTokensPath)) {
      const tRaw = await fsp.readFile(updated.designTokensPath, "utf-8").catch(() => "");
      const tParsed = PageDesignTokensSchema.safeParse(tRaw ? JSON.parse(tRaw) : null);
      if (tParsed.success) tokens = tParsed.data;
    }

    this.suppressWatcherFor(id);
    await fsp.writeFile(updated.notesFile, buildNotesMarkdown(updated, tokens), "utf-8");
    await fsp.writeFile(
      path.join(itemDir, "meta.json"),
      JSON.stringify(updated, null, 2) + "\n",
      "utf-8"
    );

    const next = entries.map((e) => (e.id === id ? updated : e));
    await this.writeIndex(next);
    return updated;
  }

  async getDesignTokens(id: string): Promise<PageDesignTokens | null> {
    const entry = await this.getReference(id);
    if (!entry?.designTokensPath || !fs.existsSync(entry.designTokensPath)) return null;
    try {
      const raw = await fsp.readFile(entry.designTokensPath, "utf-8");
      const parsed = PageDesignTokensSchema.safeParse(JSON.parse(raw));
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  }

  async listReferences(): Promise<DesignReferenceEntry[]> {
    return this.readIndex();
  }

  async getReference(id: string): Promise<DesignReferenceEntry | null> {
    const entries = await this.readIndex();
    return entries.find((e) => e.id === id) ?? null;
  }

  async deleteReference(id: string): Promise<boolean> {
    const entries = await this.readIndex();
    const exists = entries.some((e) => e.id === id);
    if (!exists) return false;

    this.suppressWatcherFor(id, 1200);
    const itemDir = path.join(this.itemsDir, path.basename(id));
    await fsp.rm(itemDir, { recursive: true, force: true }).catch(() => {});
    await this.writeIndex(entries.filter((e) => e.id !== id));
    return true;
  }

  async markUsed(ids: string[]): Promise<string[]> {
    if (ids.length === 0) return [];
    const idSet = new Set(ids);
    const entries = await this.readIndex();
    const now = new Date().toISOString();
    const updatedIds: string[] = [];

    for (const entry of entries) {
      if (!idSet.has(entry.id)) continue;
      entry.usageCount = (entry.usageCount ?? 0) + 1;
      entry.lastUsedAt = now;
      entry.updatedAt = now;
      updatedIds.push(entry.id);
      this.suppressWatcherFor(entry.id);
      const metaPath = path.join(this.itemsDir, path.basename(entry.id), "meta.json");
      await fsp.writeFile(metaPath, JSON.stringify(entry, null, 2) + "\n", "utf-8").catch(() => {});
    }

    if (updatedIds.length > 0) {
      await this.writeIndex(entries);
    }
    return updatedIds;
  }
}
