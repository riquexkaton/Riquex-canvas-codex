import * as z from "zod";
import { FrameRequirementsSchema } from "./requirements.js";
import type { ReviewFeedback } from "../review/findings.js";

export const ViewportPresetSchema = z.enum(["desktop", "tablet", "mobile", "custom"]);
export type ViewportPreset = z.infer<typeof ViewportPresetSchema>;

export const VIEWPORT_DIMENSIONS: Record<
  Exclude<ViewportPreset, "custom">,
  { width: number; height: number; label: string }
> = {
  desktop: { width: 1200, height: 780, label: "Desktop 1200×780" },
  tablet: { width: 768, height: 900, label: "Tablet 768×900" },
  mobile: { width: 390, height: 820, label: "Mobile 390×820" }
};

export const PrototypeGenerationStatusSchema = z.enum(["generating", "ready", "error"]);
export type PrototypeGenerationStatus = z.infer<typeof PrototypeGenerationStatusSchema>;

export const PrototypeGenerationKindSchema = z.enum(["create", "edit", "scan"]);
export type PrototypeGenerationKind = z.infer<typeof PrototypeGenerationKindSchema>;

export const PrototypeMetaSchema = z.object({
  id: z.string().min(1),
  requirements: FrameRequirementsSchema.optional(),
  title: z.string().min(1),
  description: z.string().optional(),
  x: z.number(),
  y: z.number(),
  width: z.number().min(200),
  height: z.number().min(200),
  viewport: ViewportPresetSchema.default("desktop"),
  interactive: z.boolean().default(true),
  linkedConversationId: z.string().nullable().default(null),
  generationStatus: PrototypeGenerationStatusSchema.default("ready"),
  generationKind: PrototypeGenerationKindSchema.optional(),
  generationLabel: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string()
});

export type PrototypeMeta = z.infer<typeof PrototypeMetaSchema> & { review?: ReviewFeedback };

export const CreatePrototypeInputSchema = z.object({
  requirements: FrameRequirementsSchema.optional(),
  id: z.string().min(1).regex(/^[a-z0-9-]+$/).optional(),
  title: z.string().min(1),
  description: z.string().optional(),
  html: z.string().optional(),
  viewport: ViewportPresetSchema.default("desktop"),
  interactive: z.boolean().optional(),
  width: z.number().min(200).optional(),
  height: z.number().min(200).optional(),
  x: z.number().optional(),
  y: z.number().optional(),
  linkedConversationId: z.string().nullable().optional(),
  generationStatus: PrototypeGenerationStatusSchema.optional(),
  generationKind: PrototypeGenerationKindSchema.optional(),
  generationLabel: z.string().optional()
});
export type CreatePrototypeInput = z.infer<typeof CreatePrototypeInputSchema>;
