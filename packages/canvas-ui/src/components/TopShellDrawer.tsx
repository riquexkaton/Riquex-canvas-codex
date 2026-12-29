import { DockSurface } from "./CanvasBackground";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Check,
  ChevronDown,
  Crosshair,
  Loader2,
  MessageSquare,
  MousePointerClick,
  Pencil,
  Pin,
  RotateCcw,
  Send,
  Trash2,
  X
} from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { canDispatchComment, type CanvasComment } from "@riquex/shared";
import { useCanvasStore } from "../store/canvasStore";
import { apiFetch } from "../lib/api";
import { dispatchComments } from "../lib/comments";

const COLLAPSED_HEIGHT = 36;
const EXPANDED_WIDTH = 440;

function StatusChip({ status }: { status: CanvasComment["status"] }) {
  const map: Record<CanvasComment["status"], { cls: string; label: string }> = {
    in_progress: {
      cls: "bg-[var(--cs-secondary-container)] text-[var(--cs-on-secondary)]",
      label: "En proceso"
    },
    queued: {
      cls: "bg-[var(--cs-secondary-container)] text-[var(--cs-on-secondary)]",
      label: "En cola"
    },
    resolved: { cls: "bg-[var(--cs-surface-high)] text-[var(--cs-ink-2)]", label: "Resuelto" },
    unlinked: { cls: "bg-[var(--cs-shell)] text-[var(--cs-ink-3)]", label: "Sin vínculo" },
    error: { cls: "bg-[var(--cs-coral)]/18 text-[var(--cs-coral)]", label: "Error" },
    pending: { cls: "bg-[var(--cs-surface-high)] text-[var(--cs-primary)]", label: "Pendiente" }
  };
  const item = map[status] || map.pending;
  return (
    <span className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-medium ${item.cls}`}>
      {item.label}
    </span>
  );
}

export function TopShellDrawer() {
  const collapsedMeasureRef = useRef<HTMLDivElement>(null);
  const expandedMeasureRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const [collapsedWidth, setCollapsedWidth] = useState(176);
  const [expandedHeight, setExpandedHeight] = useState(220);
  const [viewportWidth, setViewportWidth] = useState(() => window.innerWidth);
  const [dispatching, setDispatching] = useState<string | null>(null);
  const [editing, setEditing] = useState<{id: string; body: string} | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [cleaning, setCleaning] = useState(false);

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const {
    topDrawerTab,
    mode,
    prototypes,
    comments,
    curatingReferenceIds,
    activeConversationId,
    toast,
    setTopDrawerTab,
    setSelectedCommentId,
    upsertComment,
    removeComment,
    requestFocusPrototype,
    showToast
  } = useCanvasStore(
    useShallow((s) => ({
      topDrawerTab: s.topDrawerTab,
      mode: s.mode,
      prototypes: s.prototypes,
      comments: s.comments,
      curatingReferenceIds: s.curatingReferenceIds,
      activeConversationId: s.activeConversationId,
      toast: s.toast,
      setTopDrawerTab: s.setTopDrawerTab,
      setSelectedCommentId: s.setSelectedCommentId,
      upsertComment: s.upsertComment,
      removeComment: s.removeComment,
      requestFocusPrototype: s.requestFocusPrototype,
      showToast: s.showToast
    }))
  );

  const isOpen = topDrawerTab !== null;
  useLayoutEffect(() => {
    if (!isOpen) return;
    const opener = document.activeElement;
    openerRef.current = opener instanceof HTMLElement && opener !== document.body ? opener : null;
    closeRef.current?.focus({ preventScroll: true });
  }, [isOpen]);

  const closeDrawer = () => {
    setTopDrawerTab(null);
    requestAnimationFrame(() => {
      const opener = openerRef.current;
      (opener?.isConnected ? opener : pillRef.current)?.focus({ preventScroll: true });
    });
  };
  const scopedProtos = activeConversationId
    ? prototypes.filter((p) => p.linkedConversationId === activeConversationId)
    : [];
  const scopedProtoIds = new Set(scopedProtos.map((p) => p.id));
  const visibleComments = activeConversationId
    ? comments.filter(
        (c) =>
          c.linkedConversationId === activeConversationId ||
          (c.prototypeId !== null && scopedProtoIds.has(c.prototypeId))
      )
    : [];

  const workingCount = visibleComments.filter(
    (c) => c.status === "in_progress" || c.status === "queued"
  ).length;
  const openCommentsCount = visibleComments.filter((c) => c.status !== "resolved").length;
  const resolvedComments = visibleComments.filter((c) => c.status === "resolved");
  const pendingLinked = visibleComments.filter(canDispatchComment);
  const busy = Boolean(dispatching || editing || cleaning);
  useEffect(() => {
    if (!isOpen) setError("");
    if (editing && (!isOpen || !comments.some(c => c.id === editing.id && c.status === "pending"))) {
      setEditing(null);
    }
  }, [isOpen, comments, editing]);
  const activeOpProto = scopedProtos.find((p) => p.generationStatus === "generating") ?? null;
  const generatingAny = Boolean(activeOpProto);
  const curatingAny = curatingReferenceIds.length > 0;
  const activeOpLabel = activeOpProto?.generationLabel;

  const collapsedLabel = toast
    ? toast.message
    : activeOpLabel === "Revisando…"
      ? "Revisando diseño…"
      : activeOpLabel === "Editando…"
        ? "Editando diseño…"
        : activeOpLabel && activeOpLabel !== "Generando…"
          ? activeOpLabel
          : generatingAny
            ? "Generando diseño…"
            : curatingAny
              ? curatingReferenceIds.length > 1
                ? `Curando ${curatingReferenceIds.length} referencias…`
                : "Curando referencia con IA…"
              : workingCount > 0
                ? "Aplicando comentarios…"
                : mode === "pick"
                  ? "Señala un elemento"
                  : mode === "free-pin"
                    ? "Haz clic para dejar pin"
                    : mode === "interact"
                      ? "Interactuando"
                      : openCommentsCount > 0
                        ? `Comentarios (${openCommentsCount})`
                        : "Comentarios";

  useLayoutEffect(() => {
    const el = collapsedMeasureRef.current;
    if (!el) return;
    const measure = () => {
      const w = Math.ceil(el.getBoundingClientRect().width);
      if (w > 80) setCollapsedWidth(w);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [collapsedLabel]);

  useEffect(() => {
    if (!isOpen) return;
    const el = expandedMeasureRef.current;
    if (!el) return;
    const measure = () => {
      const h = Math.ceil(el.getBoundingClientRect().height);
      if (h > COLLAPSED_HEIGHT) setExpandedHeight(h);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isOpen, visibleComments.length, pendingLinked.length]);

  const handleDispatch = async (id?: string) => {
    if (busy || !pendingLinked.length) return;
    setError("");
    setDispatching(id ?? "batch");
    try {
      const reason = await dispatchComments(id ?? pendingLinked.map(c => c.id));
      if (reason) setError(reason);
    } finally {
      setDispatching(null);
    }
  };

  const saveEdit = async () => {
    if (!editing?.body.trim() || saving) return;
    setSaving(true);
    setError("");
    try {
      const res = await apiFetch(`api/comments/${editing.id}`, {
        method: "PATCH", body: JSON.stringify({ body: editing.body.trim() })
      });
      const data = await res.json();
      if (res.ok) {
        upsertComment(data);
        setEditing(null);
      } else setError(data.reason || "No se pudo guardar el cambio.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    const res = await apiFetch(`api/comments/${id}`, { method: "DELETE" });
    if (res.ok) removeComment(id);
  };

  const deleteCommentList = async (targets: CanvasComment[]) => {
    if (targets.length === 0 || cleaning) return;
    setCleaning(true);
    try {
      const results = await Promise.all(
        targets.map(async (c) => {
          const res = await apiFetch(`api/comments/${c.id}`, { method: "DELETE" });
          return res.ok ? c.id : null;
        })
      );
      let removed = 0;
      for (const id of results) {
        if (id) {
          removeComment(id);
          removed++;
        }
      }
      if (removed > 0) {
        showToast(
          `${removed} comentario${removed === 1 ? "" : "s"} limpiado${removed === 1 ? "" : "s"}`,
          "info"
        );
      }
    } finally {
      setCleaning(false);
    }
  };

  const handleCleanComments = () => {
    if (cleaning || visibleComments.length === 0) return;
    if (resolvedComments.length > 0) {
      void deleteCommentList(resolvedComments);
      return;
    }
    useCanvasStore.getState().setDialog({
      kind: "confirm",
      title: "Limpiar comentarios",
      message: `¿Seguro que quieres eliminar los ${visibleComments.length} comentarios de este chat?`,
      confirmLabel: "Limpiar todo",
      danger: true,
      onConfirm: () => {
        void deleteCommentList(visibleComments);
      }
    });
  };

  const handleResolve = async (c: CanvasComment) => {
    const nextStatus = c.status === "resolved" ? "pending" : "resolved";
    const res = await apiFetch(`api/comments/${c.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus })
    });
    if (res.ok) upsertComment((await res.json()) as CanvasComment);
  };

  const availableWidth = Math.max(0, viewportWidth - 108);
  const targetWidth = Math.min(EXPANDED_WIDTH, availableWidth);
  const compact = targetWidth < 310;

  return (
    <div className={`pointer-events-none absolute left-0 right-0 top-0 flex justify-center ${isOpen ? "z-[65]" : "z-30"}`}>
      <div
        ref={collapsedMeasureRef}
        aria-hidden="true"
        className="pointer-events-none invisible fixed -top-40 left-0 flex h-[36px] items-center gap-2 whitespace-nowrap px-4 text-[11.5px] font-medium"
      >
        <MessageSquare className="h-3.5 w-3.5 shrink-0" />
        <span>{collapsedLabel}</span>
        <ChevronDown className="h-3 w-3 shrink-0" />
      </div>

      <motion.div
        initial={false}
        animate={{
          width: isOpen ? targetWidth : collapsedWidth,
          height: isOpen ? Math.min(expandedHeight, 440) : COLLAPSED_HEIGHT,
          "--rq-radius": isOpen ? "26px" : "18px"
        }}
        transition={{ type: "spring", stiffness: 360, damping: 30, mass: 0.9 }}
        style={{ maxWidth: "calc(100vw - 108px)" }}
        className="rq-dock rq-dock-top os-squircle pointer-events-auto relative"
      >
        <DockSurface />

        <div className="os-squircle relative h-full w-full overflow-hidden rounded-[inherit]">
          <AnimatePresence initial={false}>
            {!isOpen && (
              <motion.button
                key="top-pill"
                ref={pillRef}
                type="button"
                onClick={() => setTopDrawerTab("comments")}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                style={{ width: Math.min(collapsedWidth, availableWidth), x: "-50%" }}
                className="absolute left-1/2 top-0 flex h-[36px] items-center justify-center gap-2 whitespace-nowrap px-4 text-[11.5px] font-medium text-[var(--cs-ink-2)] transition-colors hover:text-[var(--cs-ink)]"
              >
                {generatingAny || workingCount > 0 || curatingAny ? (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--cs-primary)]" />
                ) : mode === "pick" ? (
                  <Crosshair className="h-3.5 w-3.5 shrink-0 text-[var(--cs-primary)]" />
                ) : mode === "free-pin" ? (
                  <Pin className="h-3.5 w-3.5 shrink-0 text-[var(--cs-primary)]" />
                ) : mode === "interact" ? (
                  <MousePointerClick className="h-3.5 w-3.5 shrink-0 text-[var(--cs-primary)]" />
                ) : (
                  <MessageSquare className="h-3.5 w-3.5 shrink-0 text-[var(--cs-primary)]" />
                )}
                <span className="max-w-[260px] truncate">{collapsedLabel}</span>
                <ChevronDown className="h-3 w-3 shrink-0 opacity-60" />
              </motion.button>
            )}

            {isOpen && (
              <motion.div
                ref={expandedMeasureRef}
                key="top-drawer"
                role="region"
                aria-label="Hilos de comentarios"
                onKeyDown={e => {
                  if (e.key !== "Escape" || e.nativeEvent.isComposing) return;
                  e.stopPropagation();
                  closeDrawer();
                }}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                style={{ width: targetWidth, x: "-50%" }}
                className="absolute left-1/2 top-0 flex max-h-[min(440px,calc(100dvh-72px))] flex-col p-3.5"
              >
                <div className="mb-2.5 flex shrink-0 flex-wrap items-center gap-1.5">
                    <span className="mr-auto text-[12.5px] font-semibold text-[var(--cs-ink)]">Comentarios</span>
                    {pendingLinked.length > 0 && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDispatch()}
                        className={`inline-flex h-7 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--cs-primary)] px-3 text-[11.5px] font-medium text-[var(--cs-on-primary)] hover:brightness-105 focus-visible:!outline-[var(--cs-on-primary)] disabled:opacity-50 ${compact ? "order-last w-full" : ""}`}
                      >
                        {dispatching === "batch" ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
                        <span>Enviar lote ({pendingLinked.length})</span>
                      </button>
                    )}
                    {visibleComments.length > 0 && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleCleanComments}
                        title={
                          resolvedComments.length > 0
                            ? `Eliminar ${resolvedComments.length} comentario(s) resuelto(s)`
                            : `Eliminar los ${visibleComments.length} comentarios de este chat`
                        }
                        className="inline-flex h-7 items-center gap-1 rounded-full bg-[var(--cs-surface)] px-2 text-[11px] font-medium text-[var(--cs-ink-2)] transition hover:bg-[var(--cs-surface-high)] hover:text-[var(--cs-coral)] disabled:opacity-40"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span className={targetWidth < 390 ? "sr-only" : ""}>
                          {resolvedComments.length > 0
                            ? `Limpiar (${resolvedComments.length})`
                            : "Limpiar"}
                        </span>
                      </button>
                    )}
                    <button
                      ref={closeRef}
                      type="button"
                      title="Cerrar comentarios"
                      onClick={closeDrawer}
                      className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--cs-ink-2)] hover:bg-[var(--cs-surface-high)] hover:text-[var(--cs-ink)]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                </div>
                {error && <p role="alert" className="mb-2 text-[11.5px] text-[var(--cs-coral)]">{error}</p>}
                <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain pr-0.5">
                  {visibleComments.length === 0 && (
                    <div className="os-squircle rounded-[18px] bg-[var(--cs-surface)] p-5 text-center text-[11.5px] text-[var(--cs-ink-3)]">
                      Presiona <kbd className="rounded bg-[var(--cs-shell)] px-1.5 py-0.5 font-mono">C</kbd> y haz clic sobre cualquier elemento para comentar.
                    </div>
                  )}

                  {visibleComments.map((c) => {
                    const proto = c.prototypeId
                      ? prototypes.find((p) => p.id === c.prototypeId)
                      : null;
                    if (editing?.id === c.id) return (
                      <form key={c.id} className="os-squircle rounded-[18px] bg-[var(--cs-surface)] p-2.5"
                        onSubmit={e => { e.preventDefault(); void saveEdit(); }}>
                        <textarea
                          autoFocus
                          aria-label="Editar comentario"
                          rows={3}
                          disabled={saving}
                          value={editing.body}
                          onChange={e => setEditing({id: c.id, body: e.target.value})}
                          onKeyDown={e => {
                            if (e.key === "Escape") { e.stopPropagation(); setEditing(null); }
                            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                              e.preventDefault(); void saveEdit();
                            }
                          }}
                          className="os-squircle block w-full resize-none rounded-[12px] bg-[var(--cs-shell)] p-2 text-[12px] text-[var(--cs-ink)]"
                        />
                        <div className="mt-2 flex justify-end gap-1.5 text-[11.5px] font-medium">
                          <button type="button" disabled={saving} onClick={() => setEditing(null)}
                            className="h-7 rounded-full px-2.5 text-[var(--cs-ink-2)] hover:bg-[var(--cs-surface-high)]">Cancelar</button>
                          <button type="submit" disabled={!editing.body.trim() || saving}
                            className="h-7 rounded-full bg-[var(--cs-primary)] px-3 text-[var(--cs-on-primary)] hover:brightness-105 focus-visible:!outline-[var(--cs-on-primary)] disabled:opacity-50">Guardar</button>
                        </div>
                      </form>
                    );
                    return (
                      <div key={c.id} className="os-squircle grid grid-cols-[minmax(0,1fr)_auto] rounded-[18px] bg-[var(--cs-surface)] transition hover:bg-[var(--cs-surface-high)]">
                        <button
                          type="button"
                          disabled={busy}
                          aria-label={`Abrir comentario${proto ? " en " + proto.title : ""}. ${c.body}`}
                          onClick={() => {
                            setSelectedCommentId(c.id);
                            setTopDrawerTab(null);
                            if (proto) requestFocusPrototype(proto.id);
                          }}
                          className={`os-squircle col-span-full row-span-2 row-start-1 grid min-w-0 grid-cols-subgrid gap-y-1.5 rounded-[inherit] text-left ${compact ? "p-2" : "p-3"}`}
                        >
                          <span className="flex h-6 min-w-0 items-center gap-1.5">
                            <StatusChip status={c.status} />
                            {proto && !compact && (
                              <span className="truncate text-[10.5px] text-[var(--cs-ink-2)]">
                                {proto.title}
                              </span>
                            )}
                          </span>
                          <span className="col-span-full min-w-0">
                            {proto && compact && <span className="mb-1 block truncate text-[10.5px] text-[var(--cs-ink-2)]">{proto.title}</span>}
                            <span className="block whitespace-pre-wrap wrap-anywhere text-[12px] leading-snug text-[var(--cs-ink)]">{c.body}</span>
                            {c.replies.length > 0 && (
                              <span className="mt-1 block whitespace-pre-wrap wrap-anywhere text-[11.5px] text-[var(--cs-ink-2)]">
                                {c.replies.at(-1)?.body}
                              </span>
                            )}
                            {c.dom && (
                              <code className="mt-1.5 block truncate font-mono text-[10px] text-[var(--cs-ink-2)]">
                                &lt;{c.dom.tagName}&gt; {c.dom.selector}
                              </code>
                            )}
                          </span>
                        </button>
                        <div className={`col-start-2 row-start-1 flex self-start ${compact ? "mr-2 mt-2" : "mr-3 mt-3 gap-0.5"}`}>
                            {canDispatchComment(c) && (
                              <button type="button" disabled={busy} title="Enviar a Codex"
                                onClick={() => void handleDispatch(c.id)}
                                className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--cs-primary)] hover:bg-[var(--cs-shell)] disabled:opacity-50">
                                {dispatching === c.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                              </button>
                            )}
                            {c.status === "pending" && (
                              <button type="button" disabled={busy} title="Editar comentario"
                                onClick={() => { setError(""); setEditing({ id: c.id, body: c.body }); }}
                                className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--cs-ink-2)] hover:bg-[var(--cs-shell)] hover:text-[var(--cs-primary)] disabled:opacity-50">
                                <Pencil className="h-3 w-3" />
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busy}
                              title={c.status === "resolved" ? "Reabrir comentario" : "Marcar resuelto"}
                              onClick={() => void handleResolve(c)}
                              className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--cs-ink-3)] hover:bg-[var(--cs-shell)] hover:text-[var(--cs-primary)]"
                            >
                              {c.status === "resolved" ? <RotateCcw className="h-3 w-3" /> : <Check className="h-3 w-3" />}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              title="Eliminar"
                              onClick={() => void handleDelete(c.id)}
                              className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--cs-ink-3)] hover:bg-[var(--cs-shell)] hover:text-[var(--cs-coral)]"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </div>
  );
}

