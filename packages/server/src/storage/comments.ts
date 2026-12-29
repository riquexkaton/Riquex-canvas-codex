import fs from "node:fs/promises";
import crypto from "node:crypto";
import {
  CanvasComment, CanvasCommentSchema, canDispatchComment, CommentStatus,
  CreateCommentInput, PrototypeMeta
} from "@riquex/shared";

export class CommentStore {
  constructor(
    private readonly canvasDir: string,
    private readonly commentsFile: string,
    private readonly getPrototype: (id: string) => Promise<PrototypeMeta | null>
  ) {}

  async listComments(): Promise<CanvasComment[]> {
    try {
      const raw = await fs.readFile(this.commentsFile, "utf-8");
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return [];
      return arr
        .map((item) => CanvasCommentSchema.safeParse(item))
        .filter((r) => r.success)
        .map((r) => r.data);
    } catch {
      return [];
    }
  }

  async saveComments(comments: CanvasComment[]): Promise<void> {
    await fs.mkdir(this.canvasDir, { recursive: true });
    await fs.writeFile(this.commentsFile, JSON.stringify(comments, null, 2) + "\n", "utf-8");
  }

  async getComment(id: string): Promise<CanvasComment | null> {
    const comments = await this.listComments();
    return comments.find((c) => c.id === id) ?? null;
  }

  async createComment(input: CreateCommentInput): Promise<CanvasComment> {
    const id = `cmt_${crypto.randomBytes(5).toString("hex")}`;
    const now = new Date().toISOString();

    let linkedConversationId: string | null = null;
    if (input.prototypeId) {
      const proto = await this.getPrototype(input.prototypeId);
      linkedConversationId = proto?.linkedConversationId ?? input.activeConversationId ?? null;
    } else if (input.activeConversationId) {
      linkedConversationId = input.activeConversationId;
    }

    const status: CommentStatus = !linkedConversationId
      ? "unlinked"
      : input.autoDispatch
        ? "queued"
        : "pending";

    const comment: CanvasComment = {
      id,
      anchorType: input.anchorType,
      prototypeId: input.prototypeId,
      linkedConversationId,
      x: input.x,
      y: input.y,
      body: input.body,
      status,
      dom: input.dom,
      replies: [],
      createdAt: now,
      updatedAt: now
    };

    const comments = await this.listComments();
    comments.push(comment);
    await this.saveComments(comments);
    return comment;
  }

  async updateComment(
    id: string,
    patch: {
      body?: string;
      status?: CommentStatus;
      reply?: { author: "user" | "antigravity"; body: string };
      lastError?: string;
      linkedConversationId?: string | null;
      x?: number;
      y?: number;
      anchorType?: CanvasComment["anchorType"];
      clearDom?: boolean;
    }
  ): Promise<CanvasComment | null> {
    const comments = await this.listComments();
    const idx = comments.findIndex((c) => c.id === id);
    if (idx === -1) return null;

    const current = comments[idx];
    if (patch.body !== undefined && (current.status !== "pending" || !patch.body.trim())) {
      throw new Error("Solo puedes editar comentarios pendientes con texto.");
    }
    const status = patch.reply?.author === "user" && current.linkedConversationId
      ? "pending" : patch.status ?? current.status;
    const replies = [...current.replies];
    if (patch.reply) {
      replies.push({
        id: `rep_${crypto.randomBytes(4).toString("hex")}`,
        author: patch.reply.author,
        body: patch.reply.body,
        createdAt: new Date().toISOString()
      });
    }

    const updated: CanvasComment = {
      ...current,
      body: patch.body?.trim() ?? current.body,
      status,
      dispatchId: status === "in_progress" ? current.dispatchId : undefined,
      x: typeof patch.x === "number" && Number.isFinite(patch.x) ? Math.round(patch.x) : current.x,
      y: typeof patch.y === "number" && Number.isFinite(patch.y) ? Math.round(patch.y) : current.y,
      anchorType: patch.anchorType ?? current.anchorType,
      dom: patch.clearDom ? undefined : current.dom,
      linkedConversationId:
        patch.linkedConversationId !== undefined
          ? patch.linkedConversationId
          : current.linkedConversationId,
      lastError: patch.lastError !== undefined ? patch.lastError : current.lastError,
      replies,
      updatedAt: new Date().toISOString()
    };

    comments[idx] = updated;
    await this.saveComments(comments);
    return updated;
  }

  async dispatchComments(ids: string[]): Promise<CanvasComment[]> {
    const requested = new Set(ids);
    const comments = await this.listComments();
    const selected = comments.filter(c => requested.has(c.id) && canDispatchComment(c));
    if (!selected.length) return [];
    const dispatchId = crypto.randomUUID();
    const now = new Date().toISOString();
    for (const comment of selected) {
      comment.status = "in_progress";
      comment.dispatchId = dispatchId;
      comment.updatedAt = now;
    }
    await this.saveComments(comments);
    return selected;
  }

  async rollbackCommentDispatch(dispatchId: string) {
    const comments = await this.listComments();
    // A delayed failure must not reopen a resolved thread or a later attempt.
    const sent = comments.filter(c => c.status === "in_progress" && c.dispatchId === dispatchId);
    if (!sent.length) return;
    const now = new Date().toISOString();
    for (const comment of sent) {
      comment.status = "pending";
      delete comment.dispatchId;
      comment.updatedAt = now;
    }
    await this.saveComments(comments);
  }

  async resolveActiveCommentsForPrototype(prototypeId: string): Promise<CanvasComment[]> {
    const comments = await this.listComments();
    const changed: CanvasComment[] = [];
    const now = new Date().toISOString();
    const next = comments.map((c) => {
      if (
        c.prototypeId === prototypeId &&
        (c.status === "in_progress" || c.status === "queued")
      ) {
        const updated: CanvasComment = {
          ...c,
          status: "resolved",
          dispatchId: undefined,
          updatedAt: now
        };
        changed.push(updated);
        return updated;
      }
      return c;
    });
    if (changed.length > 0) {
      await this.saveComments(next);
    }
    return changed;
  }

  async resolveCommentsByFilter(filter: {
    prototypeId?: string;
    commentIds?: string[];
  }): Promise<CanvasComment[]> {
    const comments = await this.listComments();
    const idSet =
      Array.isArray(filter.commentIds) && filter.commentIds.length > 0
        ? new Set(filter.commentIds)
        : null;
    const changed: CanvasComment[] = [];
    const now = new Date().toISOString();
    const next = comments.map((c) => {
      if (c.status === "resolved") return c;
      const matchesId = idSet ? idSet.has(c.id) : false;
      const matchesProto =
        !idSet && filter.prototypeId && c.prototypeId === filter.prototypeId;
      if (matchesId || matchesProto) {
        const updated: CanvasComment = {
          ...c,
          status: "resolved",
          dispatchId: undefined,
          updatedAt: now
        };
        changed.push(updated);
        return updated;
      }
      return c;
    });
    if (changed.length > 0) {
      await this.saveComments(next);
    }
    return changed;
  }

  async deleteComment(id: string): Promise<boolean> {
    const comments = await this.listComments();
    const filtered = comments.filter((c) => c.id !== id);
    if (filtered.length === comments.length) return false;
    await this.saveComments(filtered);
    return true;
  }
}
