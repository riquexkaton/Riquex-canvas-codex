import * as z from "zod";
import { ReferenceCategorySchema, ReferenceRegisterSchema, ReferenceToneSchema, ReferenceDensitySchema, ReferenceCuratedBySchema } from "./catalog.js";

export const ExtractUrlInputSchema = z.object({
  url: z.string().url(),
  includeMobile: z.boolean().default(false),
  maxSections: z.number().int().min(1).max(20).default(12),
  waitMs: z.number().int().min(0).max(10000).default(1200),
  selector: z.string().trim().optional(),
  viewportMode: z.enum(["auto", "viewport-bands"]).default("auto")
});
export type ExtractUrlInput = z.infer<typeof ExtractUrlInputSchema>;

export const SaveReferenceInputSchema = z.object({
  extractionId: z.string().min(1),
  sectionId: z.string().min(1),
  title: z.string().min(1),
  category: ReferenceCategorySchema,
  register: ReferenceRegisterSchema.default("brand"),
  tone: ReferenceToneSchema.optional(),
  density: ReferenceDensitySchema.default("balanced"),
  curatedBy: ReferenceCuratedBySchema.optional(),
  industries: z.array(z.string()).default([]),
  tags: z.array(z.string()).default([]),
  layoutAnatomy: z.string().min(10),
  whyItWorks: z.array(z.string().min(3)).min(1).max(6),
  avoidCopying: z.array(z.string().min(3)).default([]),
  userNotes: z.string().default(""),
  skeletonHtml: z.string().optional()
});
export type SaveReferenceInput = z.infer<typeof SaveReferenceInputSchema>;

export const SaveFullPageReferenceInputSchema = z.object({
  extractionId: z.string().min(1),
  title: z.string().min(1),
  register: ReferenceRegisterSchema.default("brand"),
  tone: ReferenceToneSchema.optional(),
  density: ReferenceDensitySchema.default("balanced"),
  curatedBy: ReferenceCuratedBySchema.optional(),
  industries: z.array(z.string()).default([]),
  tags: z.array(z.string()).default([]),
  layoutAnatomy: z.string().optional(),
  whyItWorks: z.array(z.string().min(3)).max(6).optional(),
  avoidCopying: z.array(z.string().min(3)).optional(),
  userNotes: z.string().default(""),
  sectionIds: z.array(z.string()).optional()
});
export type SaveFullPageReferenceInput = z.infer<typeof SaveFullPageReferenceInputSchema>;

export const UpdateReferenceInputSchema = z.object({
  title: z.string().min(1).optional(),
  category: ReferenceCategorySchema.optional(),
  register: ReferenceRegisterSchema.optional(),
  tone: ReferenceToneSchema.optional(),
  density: ReferenceDensitySchema.optional(),
  curatedBy: ReferenceCuratedBySchema.optional(),
  industries: z.array(z.string()).optional(),
  tags: z.array(z.string()).optional(),
  layoutAnatomy: z.string().min(1).optional(),
  whyItWorks: z.array(z.string()).optional(),
  avoidCopying: z.array(z.string()).optional(),
  userNotes: z.string().optional()
});
export type UpdateReferenceInput = z.infer<typeof UpdateReferenceInputSchema>;

export const UploadReferenceInputSchema = z.object({
  imageDataUrl: z.string().min(20),
  title: z.string().min(1),
  sourceUrl: z.string().default(""),
  sourceHostname: z.string().default("captura-local"),
  category: ReferenceCategorySchema.default("other"),
  register: ReferenceRegisterSchema.default("brand"),
  tone: ReferenceToneSchema.default("dark"),
  density: ReferenceDensitySchema.default("balanced"),
  curatedBy: ReferenceCuratedBySchema.default("user"),
  industries: z.array(z.string()).default([]),
  tags: z.array(z.string()).default([]),
  layoutAnatomy: z.string().default(""),
  whyItWorks: z.array(z.string()).default([]),
  avoidCopying: z.array(z.string()).default([]),
  userNotes: z.string().default("")
});
export type UploadReferenceInput = z.infer<typeof UploadReferenceInputSchema>;

export const SearchReferencesInputSchema = z.object({
  query: z.string().optional(),
  category: ReferenceCategorySchema.optional(),
  register: ReferenceRegisterSchema.optional(),
  tone: ReferenceToneSchema.optional(),
  industry: z.string().optional(),
  tag: z.string().optional(),
  limit: z.number().int().min(1).max(20).default(6)
});
export type SearchReferencesInput = z.infer<typeof SearchReferencesInputSchema>;

// Inputs on the wire can omit defaulted values. The server applies the
// same schemas before handing parsed values to the persistence adapter.
export interface ReferenceRequests {
  extract: z.input<typeof ExtractUrlInputSchema>;
  save: z.input<typeof SaveReferenceInputSchema>;
  "save-full-page": z.input<typeof SaveFullPageReferenceInputSchema>;
  upload: z.input<typeof UploadReferenceInputSchema>;
}
