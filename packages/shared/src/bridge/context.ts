import * as z from "zod";
import { ReferenceModeSchema } from "../references/catalog.js";

export const PromptIntentModeSchema = z.enum(["auto", "edit", "create"]);

export const UiContextPayloadSchema = z.object({
  conversationId: z.string().min(1),
  selectedPrototypeIds: z.array(z.string()).default([]),
  pinnedReferenceIds: z.array(z.string()).default([]),
  referenceMode: ReferenceModeSchema.default("faithful"),
  promptViewport: z.enum(["desktop", "tablet", "mobile"]).default("desktop"),
  promptInteractive: z.boolean().default(true)
});
export type UiContextPayload = z.infer<typeof UiContextPayloadSchema>;
