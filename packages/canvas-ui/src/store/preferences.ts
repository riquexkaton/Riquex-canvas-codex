import type { CanvasSettings } from "@riquex/shared";
import { apiFetch } from "../lib/api";

export const prefs = (() => {
  try { return window.localStorage } catch {
    const values=new Map<string,string>()
    return {getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>values.set(k,v),removeItem:(k:string)=>values.delete(k)}
  }
})()

export function readHostConversationId(): string | null {
  return "codex";
}

export function readInitialConversationId(): string | null {
  return readHostConversationId() || prefs.getItem("rq_active_conversation_id") || null;
}

export function readInitialHue(): number {
  const saved = prefs.getItem("rq_accent_hue");
  if (saved !== null && saved.trim() !== "") {
    const num = Number(saved);
    if (Number.isFinite(num) && num >= 0 && num <= 360) return num;
  }
  return 290;
}

export function readInitialIntensity(): number {
  const saved = prefs.getItem("rq_accent_intensity");
  if (saved !== null && saved.trim() !== "") {
    const num = Number(saved);
    if (Number.isFinite(num) && num >= 0 && num <= 100) return num;
  }
  return 72;
}

export function readInitialBool(key: string, fallback: boolean): boolean {
  const saved = prefs.getItem(key);
  if (saved === "true") return true;
  if (saved === "false") return false;
  return fallback;
}

// A restored panel can still receive the old MCP server's unversioned default.
// Only a current server or a choice made in this panel can enable instant sends.
export function immediateDelivery(settings: CanvasSettings, enabledInPanel: boolean): boolean {
  return settings.autoRun === true && (settings.version === 2 || enabledInPanel);
}

let pendingSettingsPatch: Partial<CanvasSettings> = {};
let settingsSaveTimer: number | null = null;
let lastLocalSettingsWriteAt = 0;

export function canApplySettings() {
  return Date.now() - lastLocalSettingsWriteAt > 1200;
}

export function clearPreferences(id: string) {
  if (settingsSaveTimer !== null) window.clearTimeout(settingsSaveTimer);
  settingsSaveTimer = null;
  pendingSettingsPatch = {};
  lastLocalSettingsWriteAt = 0;
  for (const key of ["rq_active_conversation_id", "rq_accent_hue", "rq_accent_intensity", "rq_auto_run",
    "rq_use_curated_refs", "rq_translucent_rail", "rq_show_neko", "rq_show_pins"]) prefs.removeItem(key);
  prefs.setItem("rq_reset_id", id);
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

export function persistSettingsToServer(patch: Partial<CanvasSettings>, debounceMs = 0) {
  lastLocalSettingsWriteAt = Date.now();
  pendingSettingsPatch = { ...pendingSettingsPatch, ...patch };
  if (debounceMs > 0) {
    if (settingsSaveTimer !== null) window.clearTimeout(settingsSaveTimer);
    settingsSaveTimer = window.setTimeout(flushPendingSettings, debounceMs);
  } else {
    flushPendingSettings();
  }
}
