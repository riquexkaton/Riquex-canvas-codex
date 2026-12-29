import * as z from "zod";
import { DomSnapshotSchema } from "./anchors.js";

export const CommentStatusSchema = z.enum([
  "unlinked",
  "pending",
  "queued",
  "in_progress",
  "resolved",
  "error"
]);
export type CommentStatus = z.infer<typeof CommentStatusSchema>;

export const CommentAnchorTypeSchema = z.enum(["canvas", "artboard", "dom"]);
export type CommentAnchorType = z.infer<typeof CommentAnchorTypeSchema>;

export const CommentReplySchema = z.object({
  id: z.string(),
  author: z.enum(["user", "antigravity"]),
  body: z.string(),
  createdAt: z.string()
});
export type CommentReply = z.infer<typeof CommentReplySchema>;

export const CanvasCommentSchema = z.object({
  id: z.string(),
  anchorType: CommentAnchorTypeSchema,
  prototypeId: z.string().nullable(),
  linkedConversationId: z.string().nullable(),
  x: z.number(),
  y: z.number(),
  body: z.string().min(1),
  status: CommentStatusSchema,
  dispatchId: z.string().optional(),
  dom: DomSnapshotSchema.optional(),
  replies: z.array(CommentReplySchema).default([]),
  lastError: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string()
});
export type CanvasComment = z.infer<typeof CanvasCommentSchema>;

export function canDispatchComment(comment: CanvasComment): boolean {
  return comment.status === "pending" && comment.anchorType !== "canvas" &&
    Boolean(comment.prototypeId && comment.linkedConversationId);
}

export const CreateCommentInputSchema = z.object({
  anchorType: CommentAnchorTypeSchema,
  prototypeId: z.string().nullable().default(null),
  x: z.number(),
  y: z.number(),
  body: z.string().min(1),
  dom: DomSnapshotSchema.optional(),
  autoDispatch: z.boolean().default(false),
  activeConversationId: z.string().nullable().optional()
});
export type CreateCommentInput = z.infer<typeof CreateCommentInputSchema>;
