import * as z from "zod";

export const DomBoundingBoxSchema = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number()
});

export const DomSnapshotSchema = z.object({
  selector: z.string(),
  tagName: z.string(),
  id: z.string().optional(),
  classes: z.array(z.string()).default([]),
  textSnippet: z.string().default(""),
  outerHTML: z.string().default(""),
  boundingBox: DomBoundingBoxSchema.optional(),
  scrollOffset: z.object({ x: z.number(), y: z.number() }).default({ x: 0, y: 0 })
});
export type DomSnapshot = z.infer<typeof DomSnapshotSchema>;
