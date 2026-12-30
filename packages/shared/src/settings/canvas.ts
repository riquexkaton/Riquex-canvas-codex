import * as z from "zod";

export type CanvasMode = "format" | "move" | "interact" | "pick" | "free-pin";

// ── Persisted Canvas User Settings ──

export const CanvasSettingsSchema = z.object({
  version: z.literal(2).default(2),
  accentHue: z.number().min(0).max(360).default(290),
  accentIntensity: z.number().min(0).max(100).default(72),
  translucentUI: z.boolean().optional(),
  autoRun: z.boolean().default(false),
  jelly: z.number().min(0).max(100).default(0),
  developerMode: z.boolean().default(false),
  directMode: z.boolean().default(false),
  saveTokens: z.boolean().default(false),
  reviewMode: z.enum(["economy", "balanced", "full", "off"]).default("balanced"),
  showNeko: z.boolean().default(true),
  nekoLevel: z.enum(["silent", "balanced", "expressive"]).default("balanced"),
  showPins: z.boolean().default(true)
});
export type CanvasSettings = z.infer<typeof CanvasSettingsSchema>;
export const DEFAULT_CANVAS_SETTINGS: CanvasSettings = CanvasSettingsSchema.parse({});
