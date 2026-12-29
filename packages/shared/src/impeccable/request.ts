import * as z from "zod";
import { ImpeccableCommandSchema } from "./commands.js";
import { ViewportPresetSchema } from "../frames/metadata.js";
import { DomSnapshotSchema } from "../comments/anchors.js";

export const ImpeccableRunInputSchema = z.object({
  command: ImpeccableCommandSchema,
  prototypeId: z.string().nullable().default(null),
  conversationId: z.string().nullable().optional(),
  customPrompt: z.string().optional(),
  viewport: ViewportPresetSchema.optional(),
  interactive: z.boolean().optional(),
  intentMode: z.enum(["auto", "edit", "create"]).optional(),
  dom: DomSnapshotSchema.optional()
});
export type ImpeccableRunInput = z.infer<typeof ImpeccableRunInputSchema>;
