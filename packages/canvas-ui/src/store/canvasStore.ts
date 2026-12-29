const prefs = (() => {
  try { return window.localStorage } catch {
    const values=new Map<string,string>()
    return {getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>values.set(k,v),removeItem:(k:string)=>values.delete(k)}
  }
})()
import { create } from "zustand";
import { temporal } from "zundo";
import type {
  CanvasComment,
  CanvasMode,
  CanvasSettings,
  CommentAnchorType,
  DesignReferenceEntry,
  DomSnapshot,
  PrototypeMeta,
  ReferenceMode,
  UiContextPayload
} from "@riquex/shared";
import { apiFetch } from "../lib/api";
import { applyAccentToRoot } from "../lib/color";

export type TopDrawerTab = "comments";
export type SettingsCategory = "appearance" | "canvas" | "neko" | "automation" | "frames" | "development" | "reset";

export interface DraftComment {
  anchorType: CommentAnchorType;
  prototypeId: string | null;
  x: number;
  y: number;
  screenX: number;
  screenY: number;
  dom?: DomSnapshot;
}

export interface LivePinPosition {
  x: number;
  y: number;
  visible: boolean;
}

export type DialogState =
  | {
      kind: "confirm";
      title: string;
      message?: string;
      confirmLabel?: string;
      danger?: boolean;
      neko?: boolean;
      onConfirm: () => void;
    }
  | {
      kind: "prompt";
      title: string;
      message?: string;
      placeholder?: string;
      defaultValue?: string;
      confirmLabel?: string;
      onSubmit: (value: string) => void;
    }
  | null;

export type ContextMenuState =
  | {
      kind: "node";
      prototypeId: string;
      screenX: number;
      screenY: number;
    }
  | {
      kind: "pane";
      screenX: number;
      screenY: number;
      flowX: number;
      flowY: number;
    }
  | null;

export function readHostConversationId(): string | null {
  return "codex";
}

function readInitialConversationId(): string | null {
  return readHostConversationId() || prefs.getItem("rq_active_conversation_id") || null;
}

function readInitialHue(): number {
  const saved = prefs.getItem("rq_accent_hue");
  if (saved !== null && saved.trim() !== "") {
    const num = Number(saved);
    if (Number.isFinite(num) && num >= 0 && num <= 360) return num;
  }
  return 290;
}

function readInitialIntensity(): number {
  const saved = prefs.getItem("rq_accent_intensity");
  if (saved !== null && saved.trim() !== "") {
    const num = Number(saved);
    if (Number.isFinite(num) && num >= 0 && num <= 100) return num;
  }
  return 72;
}

function readInitialBool(key: string, fallback: boolean): boolean {
  const saved = prefs.getItem(key);
  if (saved === "true") return true;
  if (saved === "false") return false;
  return fallback;
}

// A restored panel can still receive the old MCP server's unversioned default.
// Only a current server or a choice made in this panel can enable instant sends.
function immediateDelivery(settings: CanvasSettings, enabledInPanel: boolean): boolean {
  return settings.autoRun === true && (settings.version === 2 || enabledInPanel);
}

let pendingSettingsPatch: Partial<CanvasSettings> = {};
let settingsSaveTimer: number | null = null;
let lastLocalSettingsWriteAt = 0;

export function resetCanvasStore(id: string) {
  if (settingsSaveTimer !== null) window.clearTimeout(settingsSaveTimer);
  settingsSaveTimer = null;
  pendingSettingsPatch = {};
  lastLocalSettingsWriteAt = 0;
  for (const key of ["rq_active_conversation_id", "rq_accent_hue", "rq_accent_intensity", "rq_auto_run",
    "rq_use_curated_refs", "rq_translucent_rail", "rq_show_neko", "rq_show_pins"]) prefs.removeItem(key);
  prefs.setItem("rq_reset_id", id);
  // getInitialState includes the preferences read at startup, before the reset.
  useCanvasStore.setState({
    ...useCanvasStore.getInitialState(),
    accentHue: readInitialHue(), accentIntensity: readInitialIntensity(),
    autoRun: false, showNeko: true, showPins: true, translucentUI: false, useCuratedReferences: false
  }, true);
  useCanvasStore.temporal.getState().clear();
}

export function flushPendingSettings() {
  if (settingsSaveTimer !== null) window.clearTimeout(settingsSaveTimer);
  settingsSaveTimer = null;
  const payload = pendingSettingsPatch;
  pendingSettingsPatch = {};
  if (Object.keys(payload).length === 0) return;
  void apiFetch("api/settings", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  }).catch(() => {});
}

function persistSettingsToServer(patch: Partial<CanvasSettings>, debounceMs = 0) {
  lastLocalSettingsWriteAt = Date.now();
  pendingSettingsPatch = { ...pendingSettingsPatch, ...patch };
  if (debounceMs > 0) {
    if (settingsSaveTimer !== null) window.clearTimeout(settingsSaveTimer);
    settingsSaveTimer = window.setTimeout(flushPendingSettings, debounceMs);
  } else {
    flushPendingSettings();
  }
}

// The server sends a complete JSON snapshot even for a single changed row.
// Preserve identities so selectors and React Flow can skip the other rows.
function reconcile<T extends { id: string }>(previous: T[], incoming: T[]) {
  if (!previous.length) return incoming.length ? incoming : previous;
  const byId = new Map(previous.map(row => [row.id, row]));
  const next = incoming.map(row => {
    const old = byId.get(row.id);
    return old && JSON.stringify(old) === JSON.stringify(row) ? old : row;
  });
  return next.length === previous.length && next.every((row, i) => previous[i] === row) ? previous : next;
}

function retainFrames<T>(values: Record<string, T>, ids: Set<string>) {
  const deleted = Object.keys(values).filter(id => !ids.has(id));
  if (!deleted.length) return values;
  const next = { ...values };
  for (const id of deleted) delete next[id];
  return next;
}

// Server acknowledgements can change the timestamp without changing the edit.
function sameHistory(before: PrototypeMeta[], after: PrototypeMeta[]) {
  if (before === after) return true;
  return before.length === after.length && before.every((p, i) => {
    const next = after[i];
    if (p === next) return true;
    if (p.id !== next.id) return false;
    const { updatedAt: _, review: _review, ...a } = p;
    const { updatedAt: __, review: __review, ...b } = next;
    return JSON.stringify(a) === JSON.stringify(b);
  });
}

export interface CanvasState {
  prototypes: PrototypeMeta[];
  comments: CanvasComment[];
  mode: CanvasMode;
  autoRun: boolean;
  activeConversationId: string | null;
  connected: boolean;
  agentapiAvailable: boolean;
  workspaceDir: string;
  reloadTokens: Record<string, number>;
  reviewingIds: string[];
  setReviewing: (id: string, busy: boolean) => void;
  contentHeights: Record<string, number>;
  livePinPositions: Record<string, Record<string, LivePinPosition>>;
  draftComment: DraftComment | null;
  selectedCommentId: string | null;
  selectedPrototypeIds: string[];
  draggingNode: boolean;
  contextMenu: ContextMenuState;
  dialog: DialogState;
  topDrawerTab: TopDrawerTab | null;
  launcherOpen: boolean;
  helpOpen: boolean;
  settingsOpen: boolean;
  settingsCategory: SettingsCategory;
  referencesOpen: boolean;
  references: DesignReferenceEntry[];
  curatingReferenceIds: string[];
  recentlyUpdatedReferenceIds: Record<string, number>;
  pinnedReferenceIds: string[];
  referenceMode: ReferenceMode;
  promptViewport: UiContextPayload["promptViewport"];
  promptInteractive: boolean;
  prototypeReferenceMap: Record<string, string>;
  useCuratedReferences: boolean;
  accentHue: number;
  accentIntensity: number;
  jelly: number;
  setJelly: (value: number) => void;
  reviewMode: CanvasSettings["reviewMode"];
  setReviewMode: (mode: CanvasSettings["reviewMode"]) => void;
  translucentUI: boolean;
  setTranslucentUI: (value: boolean) => void;
  hydrated: boolean;
  nekoLevel: CanvasSettings["nekoLevel"];
  setNekoLevel: (level: CanvasSettings["nekoLevel"]) => void;
  showNeko: boolean;
  setShowNeko: (value: boolean) => void;
  showPins: boolean;
  zoom: number;
  lastActiveId: string | null;
  focusRequestId: string | null;
  playingPrototypeId: string | null;
  toast: { message: string; tone: "info" | "warn" | "error" | "success" } | null;

  setFullState: (payload: {
    prototypes: PrototypeMeta[];
    reload?: string[];
    comments: CanvasComment[];
    settings?: CanvasSettings;
    references?: DesignReferenceEntry[];
    useCuratedReferences?: boolean;
    curatingReferenceIds?: string[];
    serverConversationId: string | null;
    agentapiAvailable: boolean;
    workspaceDir: string;
  }) => void;
  applyServerSettings: (settings: CanvasSettings) => void;
  setConnected: (connected: boolean) => void;
  setMode: (mode: CanvasMode) => void;
  setAutoRun: (autoRun: boolean) => void;
  setActiveConversationId: (id: string | null) => void;
  upsertPrototype: (proto: PrototypeMeta) => void;
  removePrototypes: (ids: string[]) => void;
  bumpReload: (prototypeId: string) => void;
  setContentHeight: (prototypeId: string, height: number) => void;
  setComments: (comments: CanvasComment[]) => void;
  upsertComment: (comment: CanvasComment) => void;
  removeComment: (id: string) => void;
  setLivePinPositions: (prototypeId: string, positions: Record<string, LivePinPosition>) => void;
  setDraftComment: (draft: DraftComment | null) => void;
  setSelectedCommentId: (id: string | null) => void;
  setSelectedPrototypeIds: (ids: string[]) => void;
  setDraggingNode: (dragging: boolean) => void;
  setContextMenu: (menu: ContextMenuState) => void;
  setDialog: (dialog: DialogState) => void;
  setTopDrawerTab: (tab: TopDrawerTab | null) => void;
  setDrawerOpen: (open: boolean) => void;
  setLauncherOpen: (open: boolean) => void;
  setHelpOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean, category?: SettingsCategory) => void;
  setSettingsCategory: (category: SettingsCategory) => void;
  setReferencesOpen: (open: boolean) => void;
  setReferences: (entries: DesignReferenceEntry[]) => void;
  setCuratingReferenceIds: (ids: string[]) => void;
  applyReferencesUpdate: (payload: {
    references?: DesignReferenceEntry[];
    useCuratedReferences?: boolean;
    curatingReferenceIds?: string[];
    updatedIds?: string[];
  }) => void;
  togglePinnedReference: (id: string) => void;
  clearPinnedReferences: () => void;
  setReferenceMode: (mode: ReferenceMode) => void;
  setPromptViewport: (viewport: UiContextPayload["promptViewport"]) => void;
  setPromptInteractive: (interactive: boolean) => void;
  linkPrototypeReference: (prototypeId: string, referenceId: string) => void;
  setUseCuratedReferences: (enabled: boolean) => void;
  setAccent: (hue: number, intensity?: number) => void;
  setShowPins: (show: boolean) => void;
  setZoom: (zoom: number) => void;
  requestFocusPrototype: (id: string | null) => void;
  setPlayingPrototypeId: (id: string | null) => void;
  showToast: (message: string, tone?: "info" | "warn" | "error" | "success") => void;
}

export const useCanvasStore = create<CanvasState>()(
  temporal(
    (set) => ({
      prototypes: [],
      comments: [],
      mode: "move",
      // Only the current conversation can opt into immediate delivery.
      autoRun: false,
      activeConversationId: readInitialConversationId(),
      connected: false,
      agentapiAvailable: false,
      workspaceDir: "",
      reloadTokens: {},
      reviewingIds: [],
      setReviewing: (id, busy) => set(state => ({
        reviewingIds: busy ? [...new Set([...state.reviewingIds, id])] : state.reviewingIds.filter(key => key !== id)
      })),
      contentHeights: {},
      livePinPositions: {},
      draftComment: null,
      selectedCommentId: null,
      selectedPrototypeIds: [],
      draggingNode: false,
      contextMenu: null,
      dialog: null,
      topDrawerTab: null,
      launcherOpen: false,
      helpOpen: false,
      settingsOpen: false,
      settingsCategory: "appearance",
      referencesOpen: false,
      references: [],
      curatingReferenceIds: [],
      recentlyUpdatedReferenceIds: {},
      pinnedReferenceIds: [],
      referenceMode: "faithful",
      promptViewport: "desktop",
      promptInteractive: true,
      prototypeReferenceMap: {},
      useCuratedReferences: prefs.getItem("rq_use_curated_refs") === "true",
      accentHue: readInitialHue(),
      accentIntensity: readInitialIntensity(),
      jelly: 0,
      setJelly: (jelly) => {
        set({ jelly });
        persistSettingsToServer({ jelly }, 160);
      },
      reviewMode: "balanced",
      setReviewMode: (reviewMode) => {
        set({ reviewMode });
        persistSettingsToServer({ reviewMode });
      },
      translucentUI: readInitialBool("rq_translucent_rail", false),
      setTranslucentUI: (translucentUI) => {
        prefs.setItem("rq_translucent_rail", String(translucentUI));
        set({ translucentUI });
        persistSettingsToServer({ translucentUI });
      },
      hydrated: false,
      nekoLevel: "balanced",
      setNekoLevel: (nekoLevel) => {
        set({ nekoLevel });
        persistSettingsToServer({ nekoLevel });
      },
      showNeko: readInitialBool("rq_show_neko", true),
      setShowNeko: (showNeko) => {
        prefs.setItem("rq_show_neko", String(showNeko));
        set({ showNeko });
        persistSettingsToServer({ showNeko });
      },
      showPins: readInitialBool("rq_show_pins", true),
      zoom: 1,
      lastActiveId: null,
      focusRequestId: null,
      playingPrototypeId: null,
      toast: null,

      setFullState: ({
        prototypes,
        reload,
        comments,
        settings,
        references,
        useCuratedReferences,
        curatingReferenceIds,
        serverConversationId,
        agentapiAvailable,
        workspaceDir
      }) =>
        set((state) => {
          const hostConv = readHostConversationId();
          const resolvedConv = hostConv ?? serverConversationId ?? state.activeConversationId;
          const canApplySettings =
            Boolean(settings) && Date.now() - lastLocalSettingsWriteAt > 1200;
          if (canApplySettings && settings) {
            prefs.setItem("rq_accent_hue", String(settings.accentHue));
            if (settings.translucentUI !== undefined) prefs.setItem("rq_translucent_rail", String(settings.translucentUI));
            prefs.setItem("rq_accent_intensity", String(settings.accentIntensity));
            prefs.setItem("rq_show_neko", String(settings.showNeko ?? true));
            prefs.setItem("rq_show_pins", settings.showPins ? "true" : "false");
            applyAccentToRoot(settings.accentHue, settings.accentIntensity);
          }
          if (typeof useCuratedReferences === "boolean") {
            prefs.setItem("rq_use_curated_refs", useCuratedReferences ? "true" : "false");
          }
          const validRefIds = Array.isArray(references)
            ? new Set(references.map((r) => r.id))
            : null;
          const ids = new Set(prototypes.map(p => p.id));
          let reloadTokens = retainFrames(state.reloadTokens, ids);
          if (reload?.length) {
            reloadTokens = { ...reloadTokens };
            for (const id of reload) if (ids.has(id)) reloadTokens[id] = (reloadTokens[id] ?? 0) + 1;
          }
          return {
            hydrated: true,
            prototypes: reconcile(state.prototypes, prototypes),
            comments: reconcile(state.comments, comments),
            selectedPrototypeIds: state.selectedPrototypeIds.every(id => ids.has(id))
              ? state.selectedPrototypeIds : state.selectedPrototypeIds.filter(id => ids.has(id)),
            reloadTokens,
            contentHeights: retainFrames(state.contentHeights, ids),
            livePinPositions: retainFrames(state.livePinPositions, ids),
            agentapiAvailable,
            workspaceDir,
            activeConversationId: resolvedConv,
            ...(Array.isArray(references)
              ? {
                  references: reconcile(state.references, references),
                  pinnedReferenceIds: state.pinnedReferenceIds.every(id => validRefIds!.has(id))
                    ? state.pinnedReferenceIds : state.pinnedReferenceIds.filter(id => validRefIds!.has(id))
                }
              : {}),
            ...(typeof useCuratedReferences === "boolean" ? { useCuratedReferences } : {}),
            ...(Array.isArray(curatingReferenceIds) ? { curatingReferenceIds } : {}),
            ...(canApplySettings && settings
              ? {
                  accentHue: settings.accentHue,
                  translucentUI: settings.translucentUI ?? state.translucentUI,
                  accentIntensity: settings.accentIntensity,
                  autoRun: immediateDelivery(settings, state.autoRun),
                  jelly: settings.jelly ?? 0,
                  reviewMode: settings.reviewMode ?? "balanced",
                  nekoLevel: settings.nekoLevel ?? "balanced",
                  showNeko: settings.showNeko ?? true,
                  showPins: settings.showPins
                }
              : {})
          };
        }),

      applyServerSettings: (settings) =>
        set((state) => {
          if (Date.now() - lastLocalSettingsWriteAt <= 1200) return state;
          prefs.setItem("rq_accent_hue", String(settings.accentHue));
          if (settings.translucentUI !== undefined) prefs.setItem("rq_translucent_rail", String(settings.translucentUI));
          prefs.setItem("rq_accent_intensity", String(settings.accentIntensity));
          prefs.setItem("rq_show_neko", String(settings.showNeko ?? true));
          prefs.setItem("rq_show_pins", settings.showPins ? "true" : "false");
          applyAccentToRoot(settings.accentHue, settings.accentIntensity);
          return {
            accentHue: settings.accentHue,
            translucentUI: settings.translucentUI ?? state.translucentUI,
            accentIntensity: settings.accentIntensity,
            autoRun: immediateDelivery(settings, state.autoRun),
            jelly: settings.jelly ?? 0,
            reviewMode: settings.reviewMode ?? "balanced",
            nekoLevel: settings.nekoLevel ?? "balanced",
            showNeko: settings.showNeko ?? true,
            showPins: settings.showPins
          };
        }),

      setConnected: (connected) => set({ connected }),
      setMode: (mode) => set({ mode, draftComment: null, contextMenu: null }),
      setAutoRun: (autoRun) => {
        persistSettingsToServer({ autoRun }, 0);
        set({ autoRun });
      },

      setActiveConversationId: (id) => {
        const cleaned = id?.trim() || null;
        if (cleaned) {
          prefs.setItem("rq_active_conversation_id", cleaned);
        } else {
          prefs.removeItem("rq_active_conversation_id");
        }
        set({ activeConversationId: cleaned });
      },

      upsertPrototype: (proto) =>
        set((state) => {
          const exists = state.prototypes.some((p) => p.id === proto.id);
          const nextPrototypes = exists
            ? state.prototypes.map((p) => (p.id === proto.id ? proto : p))
            : [...state.prototypes, proto];
          return {
            prototypes: nextPrototypes,
            ...(proto.generationStatus === "generating" ? { contextMenu: null } : {})
          };
        }),

      removePrototypes: (ids) =>
        set((state) => {
          const removed = new Set(ids);
          const prototypes = state.prototypes.filter(p => !removed.has(p.id));
          const remaining = new Set(prototypes.map(p => p.id));
          const comments = state.comments.filter(c => !c.prototypeId || !removed.has(c.prototypeId));
          return {
            prototypes, comments,
            selectedPrototypeIds: state.selectedPrototypeIds.filter(id => !removed.has(id)),
            selectedCommentId: comments.some(c => c.id === state.selectedCommentId) ? state.selectedCommentId : null,
            contentHeights: retainFrames(state.contentHeights, remaining),
            reloadTokens: retainFrames(state.reloadTokens, remaining),
            livePinPositions: retainFrames(state.livePinPositions, remaining),
            prototypeReferenceMap: retainFrames(state.prototypeReferenceMap, remaining),
            focusRequestId: state.focusRequestId && removed.has(state.focusRequestId) ? null : state.focusRequestId,
            lastActiveId: state.lastActiveId && removed.has(state.lastActiveId) ? null : state.lastActiveId
          };
        }),

      bumpReload: (prototypeId) =>
        set((state) => ({
          reloadTokens: {
            ...state.reloadTokens,
            [prototypeId]: (state.reloadTokens[prototypeId] ?? 0) + 1
          }
        })),

      setContentHeight: (prototypeId, height) =>
        set((state) => {
          const clamped = Math.max(320, Math.min(16000, Math.round(height)));
          if (state.contentHeights[prototypeId] === clamped) return state;
          return {
            contentHeights: {
              ...state.contentHeights,
              [prototypeId]: clamped
            }
          };
        }),

      setComments: (comments) =>
        set((state) => ({
          comments,
          selectedCommentId:
            state.selectedCommentId && comments.some((c) => c.id === state.selectedCommentId)
              ? state.selectedCommentId
              : null
        })),

      upsertComment: (comment) =>
        set((state) => {
          const exists = state.comments.some((c) => c.id === comment.id);
          return {
            comments: exists
              ? state.comments.map((c) => (c.id === comment.id ? comment : c))
              : [...state.comments, comment]
          };
        }),

      removeComment: (id) =>
        set((state) => ({
          comments: state.comments.filter((c) => c.id !== id),
          selectedCommentId: state.selectedCommentId === id ? null : state.selectedCommentId
        })),

      setLivePinPositions: (prototypeId, positions) =>
        set((state) => {
          const prev = state.livePinPositions[prototypeId];
          if (prev && Object.keys(prev).length === Object.keys(positions).length &&
            Object.entries(positions).every(([id, p]) => prev[id]?.x === p.x &&
              prev[id].y === p.y && prev[id].visible === p.visible)) return state;
          return { livePinPositions: { ...state.livePinPositions, [prototypeId]: positions } };
        }),

      setDraftComment: (draftComment) => set({ draftComment }),
      setSelectedCommentId: (selectedCommentId) => set({ selectedCommentId }),
      setSelectedPrototypeIds: (selectedPrototypeIds) => set({ selectedPrototypeIds, ...(selectedPrototypeIds.length === 1 && { lastActiveId: selectedPrototypeIds[0] }) }),
      setDraggingNode: (draggingNode) => set({ draggingNode }),
      setContextMenu: (contextMenu) =>
        set((state) => {
          if (
            contextMenu !== null &&
            state.prototypes.some((p) => p.generationStatus === "generating")
          ) {
            return { contextMenu: null };
          }
          if (contextMenu?.kind === "node" && !state.selectedPrototypeIds.includes(contextMenu.prototypeId)) {
            return { contextMenu, selectedPrototypeIds: [contextMenu.prototypeId], lastActiveId: contextMenu.prototypeId };
          }
          return { contextMenu };
        }),
      setDialog: (dialog) => set({ dialog }),
      setTopDrawerTab: (topDrawerTab) =>
        set((s) => ({
          topDrawerTab,
          helpOpen: topDrawerTab ? false : s.helpOpen,
          settingsOpen: topDrawerTab ? false : s.settingsOpen,
          referencesOpen: topDrawerTab ? false : s.referencesOpen
        })),
      setDrawerOpen: (open) =>
        set((s) => ({
          topDrawerTab: open ? "comments" : null,
          helpOpen: open ? false : s.helpOpen,
          settingsOpen: open ? false : s.settingsOpen,
          referencesOpen: open ? false : s.referencesOpen
        })),
      setLauncherOpen: (launcherOpen) => set({ launcherOpen }),
      setHelpOpen: (helpOpen) =>
        set((s) => ({
          helpOpen,
          settingsOpen: helpOpen ? false : s.settingsOpen,
          referencesOpen: helpOpen ? false : s.referencesOpen,
          topDrawerTab: helpOpen ? null : s.topDrawerTab,
          launcherOpen: helpOpen ? false : s.launcherOpen
        })),
      setSettingsOpen: (settingsOpen, category) =>
        set((s) => ({
          settingsOpen,
          settingsCategory: category ?? s.settingsCategory,
          helpOpen: settingsOpen ? false : s.helpOpen,
          referencesOpen: settingsOpen ? false : s.referencesOpen,
          topDrawerTab: settingsOpen ? null : s.topDrawerTab,
          launcherOpen: settingsOpen ? false : s.launcherOpen
        })),
      setSettingsCategory: (settingsCategory) => set({ settingsCategory }),
      setReferencesOpen: (referencesOpen) =>
        set((s) => ({
          referencesOpen,
          helpOpen: referencesOpen ? false : s.helpOpen,
          settingsOpen: referencesOpen ? false : s.settingsOpen,
          topDrawerTab: referencesOpen ? null : s.topDrawerTab,
          launcherOpen: referencesOpen ? false : s.launcherOpen
        })),
      setReferences: (references) =>
        set((s) => {
          const valid = new Set(references.map((r) => r.id));
          return {
            references,
            pinnedReferenceIds: s.pinnedReferenceIds.filter((id) => valid.has(id))
          };
        }),
      setCuratingReferenceIds: (curatingReferenceIds) => set({ curatingReferenceIds }),
      applyReferencesUpdate: ({
        references,
        useCuratedReferences,
        curatingReferenceIds,
        updatedIds
      }) => {
        const now = Date.now();
        set((s) => {
          const nextRefs = Array.isArray(references) ? references : s.references;
          const valid = new Set(nextRefs.map((r) => r.id));
          if (typeof useCuratedReferences === "boolean") {
            prefs.setItem("rq_use_curated_refs", useCuratedReferences ? "true" : "false");
          }
          const nextRecent = { ...s.recentlyUpdatedReferenceIds };
          if (Array.isArray(updatedIds)) {
            for (const id of updatedIds) {
              nextRecent[id] = now;
            }
          }
          return {
            references: nextRefs,
            pinnedReferenceIds: s.pinnedReferenceIds.filter((id) => valid.has(id)),
            ...(typeof useCuratedReferences === "boolean" ? { useCuratedReferences } : {}),
            ...(Array.isArray(curatingReferenceIds) ? { curatingReferenceIds } : {}),
            ...(Array.isArray(updatedIds) && updatedIds.length > 0
              ? { recentlyUpdatedReferenceIds: nextRecent }
              : {})
          };
        });
        if (Array.isArray(updatedIds) && updatedIds.length > 0) {
          window.setTimeout(() => {
            set((s) => {
              const cleaned = { ...s.recentlyUpdatedReferenceIds };
              let changed = false;
              for (const id of updatedIds) {
                if (cleaned[id] === now) {
                  delete cleaned[id];
                  changed = true;
                }
              }
              return changed ? { recentlyUpdatedReferenceIds: cleaned } : s;
            });
          }, 2600);
        }
      },
      togglePinnedReference: (id) =>
        set((s) => {
          const exists = s.pinnedReferenceIds.includes(id);
          if (exists) {
            return { pinnedReferenceIds: s.pinnedReferenceIds.filter((x) => x !== id) };
          }
          return { pinnedReferenceIds: [...s.pinnedReferenceIds.slice(-2), id] };
        }),
      clearPinnedReferences: () => set({ pinnedReferenceIds: [] }),
      setReferenceMode: (referenceMode) => set({ referenceMode }),
      setPromptViewport: (promptViewport) => set({ promptViewport }),
      setPromptInteractive: (promptInteractive) => set({ promptInteractive }),
      linkPrototypeReference: (prototypeId, referenceId) =>
        set((s) => ({
          prototypeReferenceMap: { ...s.prototypeReferenceMap, [prototypeId]: referenceId }
        })),
      setUseCuratedReferences: (enabled) => {
        prefs.setItem("rq_use_curated_refs", enabled ? "true" : "false");
        set({ useCuratedReferences: enabled });
      },
      setAccent: (hue, intensity) =>
        set((state) => {
          const nextHue = ((Math.round(hue) % 360) + 360) % 360;
          const nextIntensity =
            intensity !== undefined
              ? Math.max(0, Math.min(100, Math.round(intensity)))
              : state.accentIntensity;
          prefs.setItem("rq_accent_hue", String(nextHue));
          prefs.setItem("rq_accent_intensity", String(nextIntensity));
          applyAccentToRoot(nextHue, nextIntensity);
          persistSettingsToServer({ accentHue: nextHue, accentIntensity: nextIntensity }, 180);
          return { accentHue: nextHue, accentIntensity: nextIntensity };
        }),
      setShowPins: (showPins) => {
        prefs.setItem("rq_show_pins", showPins ? "true" : "false");
        persistSettingsToServer({ showPins }, 0);
        set({ showPins });
      },
      setZoom: (zoom) => set({ zoom }),
      requestFocusPrototype: (focusRequestId) => set({ focusRequestId, ...(focusRequestId && { lastActiveId: focusRequestId }) }),
      setPlayingPrototypeId: (playingPrototypeId) =>
        set({
          playingPrototypeId,
          topDrawerTab: null,
          settingsOpen: false,
          helpOpen: false,
          referencesOpen: false,
          contextMenu: null,
          draftComment: null,
          mode: playingPrototypeId ? "interact" : "move"
        }),

      showToast: (message, tone = "info") => {
        set({ toast: { message, tone } });
        window.setTimeout(() => {
          set((s) => (s.toast?.message === message ? { toast: null } : s));
        }, 3800);
      }
    }),
    {
      partialize: (state) => ({ prototypes: state.prototypes }),
      equality: (before, after) => sameHistory(before.prototypes, after.prototypes),
      limit: 30
    }
  )
);

