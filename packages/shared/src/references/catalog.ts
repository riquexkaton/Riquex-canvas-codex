import * as z from "zod";

// ── Curated Design Reference Library (Biblioteca de Buen Gusto) ──

export const ReferencesConfigSchema = z.object({
  useCuratedReferences: z.boolean().default(false)
});
export type ReferencesConfig = z.infer<typeof ReferencesConfigSchema>;

export const ReferenceModeSchema = z.enum(["inspire", "faithful"]);
export type ReferenceMode = z.infer<typeof ReferenceModeSchema>;

export const ReferenceCuratedBySchema = z.enum(["auto", "user", "ai"]);
export type ReferenceCuratedBy = z.infer<typeof ReferenceCuratedBySchema>;

export const ReferenceSourceTypeSchema = z.enum(["url", "upload", "canvas-frame"]);
export type ReferenceSourceType = z.infer<typeof ReferenceSourceTypeSchema>;

export const REFERENCE_CATEGORIES = [
  "hero",
  "navbar",
  "feature-band",
  "bento",
  "editorial-index",
  "pricing",
  "social-proof",
  "cta",
  "footer",
  "dashboard-shell",
  "data-table",
  "card-system",
  "interactive-widget",
  "full-page",
  "other"
] as const;

export const ReferenceCategorySchema = z.enum(REFERENCE_CATEGORIES);
export type ReferenceCategory = z.infer<typeof ReferenceCategorySchema>;

export const ReferenceRegisterSchema = z.enum(["brand", "product"]);
export type ReferenceRegister = z.infer<typeof ReferenceRegisterSchema>;

export const ReferenceToneSchema = z.enum(["light", "dark", "tinted"]);
export type ReferenceTone = z.infer<typeof ReferenceToneSchema>;

export const ReferenceDensitySchema = z.enum(["airy", "balanced", "dense"]);
export type ReferenceDensity = z.infer<typeof ReferenceDensitySchema>;

export const ReferenceSectionMetricsSchema = z.object({
  width: z.number().default(0),
  height: z.number().default(0),
  paddingY: z.number().default(0),
  paddingTop: z.number().default(0),
  paddingBottom: z.number().default(0),
  paddingX: z.number().default(0),
  maxWidth: z.string().default("auto"),
  layoutType: z.enum(["grid", "flex", "block"]).default("block"),
  gridColumns: z.string().default(""),
  gap: z.string().default(""),
  fontFamilies: z.array(z.string()).default([]),
  googleFontsUrls: z.array(z.string()).default([]),
  headingPx: z.number().nullable().default(null),
  headingWeight: z.string().default(""),
  headingLineHeight: z.string().default(""),
  headingLetterSpacing: z.string().default(""),
  bodyPx: z.number().nullable().default(null),
  eyebrowFont: z.string().default(""),
  eyebrowPx: z.number().nullable().default(null),
  buttonFont: z.string().default(""),
  buttonPx: z.number().nullable().default(null),
  borderRadius: z.string().default("0px"),
  backgroundColor: z.string().default(""),
  backgroundGradient: z.string().default(""),
  textColor: z.string().default(""),
  mutedTextColor: z.string().default(""),
  accentColor: z.string().default(""),
  borderColor: z.string().default(""),
  boxShadow: z.string().default(""),
  sectionTone: ReferenceToneSchema.default("light"),
  hasMedia: z.boolean().default(false),
  hasInteractive: z.boolean().default(false),
  truncated: z.boolean().default(false)
});
export type ReferenceSectionMetrics = z.infer<typeof ReferenceSectionMetricsSchema>;

export const DEFAULT_REFERENCE_METRICS: ReferenceSectionMetrics =
  ReferenceSectionMetricsSchema.parse({});

export const PageSectionOutlineItemSchema = z.object({
  sectionId: z.string(),
  index: z.number().int().min(0),
  category: ReferenceCategorySchema,
  title: z.string(),
  tone: ReferenceToneSchema.default("light"),
  height: z.number().default(0),
  layoutType: z.enum(["grid", "flex", "block"]).default("block"),
  headingText: z.string().default(""),
  imageFileName: z.string().default("")
});
export type PageSectionOutlineItem = z.infer<typeof PageSectionOutlineItemSchema>;

export const PageDesignTokensSchema = z.object({
  googleFontsUrls: z.array(z.string()).default([]),
  fontFamilies: z.array(z.string()).default([]),
  typeScale: z
    .object({
      display: z.string().default(""),
      h1: z.string().default(""),
      h2: z.string().default(""),
      h3: z.string().default(""),
      body: z.string().default(""),
      mono: z.string().default("")
    })
    .default({ display: "", h1: "", h2: "", h3: "", body: "", mono: "" }),
  palette: z
    .object({
      bg: z.string().default(""),
      surface: z.string().default(""),
      text: z.string().default(""),
      muted: z.string().default(""),
      accent: z.string().default(""),
      border: z.string().default("")
    })
    .default({ bg: "", surface: "", text: "", muted: "", accent: "", border: "" }),
  radii: z
    .object({
      button: z.string().default("0px"),
      card: z.string().default("0px")
    })
    .default({ button: "0px", card: "0px" }),
  maxWidth: z.string().default("1440px"),
  sectionCount: z.number().int().min(0).default(0),
  sectionsOutline: z.array(PageSectionOutlineItemSchema).default([])
});
export type PageDesignTokens = z.infer<typeof PageDesignTokensSchema>;

export const ExtractedSectionCandidateSchema = z.object({
  sectionId: z.string().min(1),
  index: z.number().int().min(0),
  tag: z.string(),
  selector: z.string(),
  suggestedCategory: ReferenceCategorySchema,
  suggestedTitle: z.string(),
  sectionTone: ReferenceToneSchema.default("light"),
  bbox: z.object({
    x: z.number(),
    y: z.number(),
    width: z.number(),
    height: z.number()
  }),
  desktopImagePath: z.string(),
  mobileImagePath: z.string().nullable().default(null),
  metrics: ReferenceSectionMetricsSchema,
  headingText: z.string().default(""),
  textSnippet: z.string().default(""),
  cleanHtmlPreview: z.string().default(""),
  skeletonHtml: z.string().default("")
});
export type ExtractedSectionCandidate = z.infer<typeof ExtractedSectionCandidateSchema>;

export const UrlExtractionResultSchema = z.object({
  extractionId: z.string().min(1),
  url: z.string().url(),
  hostname: z.string(),
  pageTitle: z.string().default(""),
  pageDescription: z.string().default(""),
  extractedAt: z.string(),
  stagingDir: z.string(),
  fullPageImagePath: z.string().nullable().default(null),
  fontFamilies: z.array(z.string()).default([]),
  googleFontsUrls: z.array(z.string()).default([]),
  paletteSummary: z
    .object({
      bg: z.string().default(""),
      text: z.string().default(""),
      tone: ReferenceToneSchema.default("light")
    })
    .default({ bg: "", text: "", tone: "light" }),
  designTokens: PageDesignTokensSchema.optional(),
  sections: z.array(ExtractedSectionCandidateSchema).default([])
});
export type UrlExtractionResult = z.infer<typeof UrlExtractionResultSchema>;

export const DesignReferenceEntrySchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  sourceUrl: z.string(),
  sourceHostname: z.string(),
  category: ReferenceCategorySchema,
  register: ReferenceRegisterSchema.default("brand"),
  tone: ReferenceToneSchema.default("light"),
  density: ReferenceDensitySchema.default("balanced"),
  curatedBy: ReferenceCuratedBySchema.default("user"),
  sourceType: ReferenceSourceTypeSchema.default("url"),
  industries: z.array(z.string()).default([]),
  tags: z.array(z.string()).default([]),
  layoutAnatomy: z.string().min(1),
  whyItWorks: z.array(z.string()).default([]),
  avoidCopying: z.array(z.string()).default([]),
  userNotes: z.string().default(""),
  metrics: ReferenceSectionMetricsSchema.default(DEFAULT_REFERENCE_METRICS),
  desktopImagePath: z.string().min(1),
  mobileImagePath: z.string().nullable().default(null),
  notesFile: z.string().min(1),
  skeletonHtmlPath: z.string().nullable().default(null),
  designTokensPath: z.string().nullable().default(null),
  sectionImagePaths: z.array(z.string()).default([]),
  createdAt: z.string(),
  updatedAt: z.string(),
  usageCount: z.number().int().min(0).default(0),
  lastUsedAt: z.string().nullable().default(null)
});
export type DesignReferenceEntry = z.infer<typeof DesignReferenceEntrySchema>;

export const CuratedReferenceMatchSchema = z.object({
  id: z.string(),
  title: z.string(),
  sourceHostname: z.string(),
  sourceUrl: z.string(),
  category: ReferenceCategorySchema,
  register: ReferenceRegisterSchema,
  tone: ReferenceToneSchema,
  density: ReferenceDensitySchema,
  curatedBy: ReferenceCuratedBySchema.optional(),
  industries: z.array(z.string()),
  tags: z.array(z.string()),
  layoutAnatomy: z.string(),
  whyItWorks: z.array(z.string()),
  avoidCopying: z.array(z.string()),
  metrics: ReferenceSectionMetricsSchema.optional(),
  desktopImagePath: z.string(),
  notesFile: z.string(),
  skeletonHtmlPath: z.string().nullable().optional(),
  designTokensPath: z.string().nullable().optional(),
  sectionImagePaths: z.array(z.string()).optional(),
  matchScore: z.number(),
  matchReasons: z.array(z.string()).default([])
});
export type CuratedReferenceMatch = z.infer<typeof CuratedReferenceMatchSchema>;
