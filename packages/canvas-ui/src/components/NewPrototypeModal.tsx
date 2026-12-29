import { slide } from "./MorphPill";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AppWindow, Sparkles, X } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import type { PrototypeMeta, ViewportPreset } from "@riquex/shared";
import { useCanvasStore } from "../store/canvasStore";
import { apiFetch } from "../lib/api";
import { M3_EASE_EFFECTS, M3_SPRING_SPATIAL } from "../lib/motion";

interface NewPrototypeModalProps {
  open: boolean;
  initialPos?: { x: number; y: number } | null;
  onClose: () => void;
}

type ModalMode = "ai" | "blank";

function FrameOptions<T extends string | boolean>({ label, options, value, onChange, className }: {
  label: string;
  options: { id: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  className: string;
}) {
  const [requested, setRequested] = useState<T>();
  const reduced = useReducedMotion();
  const moving = requested === value && !reduced;
  const index = options.findIndex(option => option.id === value);
  return (
    <div role="group" aria-label={label}
      onAnimationEnd={() => setRequested(undefined)}
      className={`rq-options relative isolate flex overflow-hidden rounded-full bg-[var(--cs-surface)] px-0.5 py-1 font-medium ${className}`}>
      {/* Clip the selected colors together so the glyphs never stretch or blend. */}
      <motion.div aria-hidden="true" initial={false}
        animate={{ "--rq-slide": index, "--rq-count": options.length }}
        transition={moving ? slide : { duration: 0 }}
        className="pointer-events-none absolute inset-x-0.5 inset-y-1 z-10">
        <div key={index} className={moving ? "rq-option-fill rq-option-moving" : "rq-option-fill"}>
          {options.map(option => (
            <span key={String(option.id)} className="mx-0.5 min-w-0 flex-1 text-center">{option.label}</span>
          ))}
        </div>
      </motion.div>
      {options.map(option => (
        <button
          key={String(option.id)}
          type="button"
          aria-pressed={value === option.id}
          onClick={() => {
            if (value === option.id) return;
            setRequested(option.id);
            onChange(option.id);
          }}
          className="relative mx-0.5 min-w-0 flex-1 rounded-full py-1.5 text-[var(--cs-ink-2)] hover:text-[var(--cs-ink)]"
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function NewPrototypeModal({ open, initialPos, onClose }: NewPrototypeModalProps) {
  const {
    activeConversationId,
    agentapiAvailable,
    upsertPrototype,
    requestFocusPrototype,
    showToast
  } = useCanvasStore(
    useShallow((s) => ({
      activeConversationId: s.activeConversationId,
      agentapiAvailable: s.agentapiAvailable,
      upsertPrototype: s.upsertPrototype,
      requestFocusPrototype: s.requestFocusPrototype,
      showToast: s.showToast
    }))
  );

  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const node = dialog.current;
    if (!open || !node || node.open) return;
    node.showModal();
    node.querySelector<HTMLElement>("textarea, input")?.focus();
  }, [open]);

  const canUseAi = Boolean(activeConversationId || agentapiAvailable);
  const [modalMode, setModalMode] = useState<ModalMode>(canUseAi ? "ai" : "blank");
  const [title, setTitle] = useState("");
  const [brief, setBrief] = useState("");
  const [viewport, setViewport] = useState<Exclude<ViewportPreset, "custom">>("desktop");
  const [interactive, setInteractive] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const submitButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    // Resolve the default before the dialog mounts, including after closing in blank mode.
    if (!open) setModalMode(canUseAi ? "ai" : "blank");
  }, [open, canUseAi]);

  useEffect(() => {
    setError("");
  }, [open, modalMode]);

  useLayoutEffect(() => {
    if (open && error && !creating) {
      submitButton.current?.focus({ preventScroll: true });
      submitButton.current?.scrollIntoView({ block: "nearest" });
    }
  }, [open, error, creating]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ai = modalMode === "ai";
    if (submitting.current || (ai ? !canUseAi || !brief.trim() : !title.trim())) return;

    submitting.current = true;
    setCreating(true);
    setError("");
    const failure = ai ? "No se pudo iniciar el diseño." : "No se pudo crear el frame.";
    try {
      const res = await apiFetch(ai ? "api/prompt" : "api/prototypes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim() || undefined,
          viewport,
          interactive,
          x: initialPos?.x,
          y: initialPos?.y,
          ...(ai
            ? { prompt: brief.trim(), intentMode: "create", conversationId: activeConversationId }
            : { linkedConversationId: activeConversationId })
        })
      });
      const data = await res.json();
      if (!res.ok || (ai ? !data?.dispatched : !data?.id)) {
        setError(res.ok && data?.reason ? data.reason : failure);
        return;
      }
      const created = ai ? data.prototype : data;
      if (created?.id) {
        upsertPrototype(created as PrototypeMeta);
        requestFocusPrototype(created.id);
      }
      setTitle("");
      if (ai) setBrief("");
      showToast(ai ? "Generando diseño…" : `Frame "${created.title}" creado`, "success");
      onClose();
    } catch {
      setError(failure);
    } finally {
      submitting.current = false;
      setCreating(false);
    }
  };

  return (
    <dialog
      ref={dialog}
      aria-labelledby="new-frame-title"
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none border-0 bg-transparent p-0 text-[var(--cs-ink)] backdrop:bg-transparent"
      onKeyDown={e => {
        e.stopPropagation();
        if (e.key !== "Tab") return;
        const stops = e.currentTarget.querySelectorAll<HTMLElement>(
          "button:enabled, input:enabled, textarea:enabled"
        );
        const first = stops[0];
        const last = stops[stops.length - 1];
        if (e.target === (e.shiftKey ? first : last)) {
          e.preventDefault();
          (e.shiftKey ? last : first)?.focus();
        }
      }}
      onCancel={e => { e.preventDefault(); onClose(); }}
    >
      <AnimatePresence onExitComplete={() => {
        if (open) return;
        dialog.current?.close();
        // The context menu that opened the dialog may have unmounted.
        if (document.activeElement === document.body) {
          document.querySelector<HTMLElement>('.rq-shell aside button[aria-pressed="true"], .rq-shell aside button')?.focus();
        }
      }}>
        {open && (
          // Keep the mode buttons at the same height in both forms.
          <motion.div
            key="new-proto-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={M3_EASE_EFFECTS}
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) onClose();
            }}
            className="fixed inset-0 z-[120] flex items-start justify-center bg-black/55 px-4 pb-4 pt-[max(1rem,50dvh-15.5rem)]"
          >
            <motion.div
              key="new-proto-card"
              initial={{ opacity: 0, scale: 0.92, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 8 }}
              transition={M3_SPRING_SPATIAL}
              className="os-squircle max-h-full w-full max-w-md overflow-y-auto rounded-[28px] rq-panel p-5"
            >
              <div className="mb-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--cs-surface)] text-[var(--cs-primary)]">
                    {modalMode === "ai" ? <Sparkles className="h-4 w-4" /> : <AppWindow className="h-4 w-4" />}
                  </span>
                  <h3 id="new-frame-title" className="text-[14px] font-medium text-[var(--cs-ink)]">Nuevo frame</h3>
                </div>
                <button
                  type="button"
                  aria-label="Cerrar nuevo frame"
                  onClick={onClose}
                  className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--cs-ink-2)] hover:bg-[var(--cs-surface-high)] hover:text-[var(--cs-ink)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <FrameOptions
                label="Modo de creación"
                className="mb-4 text-[11.5px]"
                value={modalMode}
                onChange={setModalMode}
                options={[
                  { id: "ai", label: "Diseñar con IA" },
                  { id: "blank", label: "Frame en blanco" }
                ]}
              />

              <form onSubmit={handleSubmit} className="space-y-3.5">
                {modalMode === "ai" ? (
                  <div className="flex flex-col gap-1">
                    <div className="rq-field os-squircle rounded-t-[18px] rounded-b-[6px] bg-[var(--cs-surface)] px-3.5 py-2.5">
                      <label className="mb-1 block text-[10.5px] font-medium text-[var(--cs-ink-2)]">
                        ¿Qué quieres diseñar?
                      </label>
                      <textarea aria-label="¿Qué quieres diseñar?"
                        rows={3}
                        required
                        autoFocus
                        value={brief}
                        onChange={(e) => setBrief(e.target.value)}
                        placeholder="Ej. Dashboard financiero oscuro con 4 KPIs, gráfica de ingresos y tabla de transacciones…"
                        className="w-full resize-none bg-transparent text-[12.5px] leading-relaxed text-[var(--cs-ink)] placeholder-[var(--cs-ink-3)] outline-none"
                      />
                    </div>
                    <div className="rq-field os-squircle rounded-t-[6px] rounded-b-[18px] bg-[var(--cs-surface)] px-3.5 py-2">
                      <input
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        aria-label="Título (opcional)" placeholder="Título (opcional)"
                        className="w-full bg-transparent text-[12px] text-[var(--cs-ink)] placeholder-[var(--cs-ink-3)] outline-none"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="rq-field os-squircle rounded-[18px] bg-[var(--cs-surface)] px-3.5 py-2.5">
                    <label className="mb-1 block text-[10.5px] font-medium text-[var(--cs-ink-2)]">
                      Título
                    </label>
                    <input
                      type="text"
                      required
                      autoFocus
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      aria-label="Título" placeholder="Ej. Landing SaaS"
                      className="w-full bg-transparent text-[13px] text-[var(--cs-ink)] placeholder-[var(--cs-ink-3)] outline-none"
                    />
                  </div>
                )}

                <div>
                  <span className="mb-1.5 block px-1 text-[11px] font-medium text-[var(--cs-ink-2)]">
                    Viewport
                  </span>
                  <FrameOptions
                    label="Viewport"
                    className="text-[11.5px]"
                    value={viewport}
                    onChange={setViewport}
                    options={[
                      { id: "desktop", label: "Desktop" },
                      { id: "tablet", label: "Tablet" },
                      { id: "mobile", label: "Mobile" }
                    ]}
                  />
                </div>

                <div>
                  <span className="mb-1.5 block px-1 text-[11px] font-medium text-[var(--cs-ink-2)]">
                    Vista del frame
                  </span>
                  <FrameOptions
                    label="Vista del frame"
                    className="text-[11px]"
                    value={interactive}
                    onChange={setInteractive}
                    options={[
                      { id: true, label: "Interactivo (viewport)" },
                      { id: false, label: "Estático (página completa)" }
                    ]}
                  />
                </div>

                {error && (
                  <p id="new-frame-error" role="alert" className="px-1 text-[12px] leading-relaxed text-[var(--cs-coral)] [overflow-wrap:anywhere]">
                    {error} El formulario conserva tus datos.
                  </p>
                )}
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-full bg-[var(--cs-surface-high)] px-4 py-2 text-[12px] font-medium text-[var(--cs-ink)] hover:bg-[var(--cs-surface-highest)]"
                  >
                    Cancelar
                  </button>
                  <motion.button
                    ref={submitButton}
                    whileTap={{ scale: 0.94 }}
                    type="submit"
                    aria-describedby={error ? "new-frame-error" : undefined}
                    disabled={creating || (modalMode === "ai" ? !brief.trim() || !canUseAi : !title.trim())}
                    className="scroll-my-2 rounded-full bg-[var(--cs-primary)] px-5 py-2 text-[12px] font-medium text-[var(--cs-on-primary)] transition hover:brightness-105 focus-visible:outline-[var(--cs-on-primary)]! disabled:opacity-35"
                  >
                    {creating ? "Creando…" : error ? "Reintentar" : modalMode === "ai" ? "Crear y diseñar" : "Crear frame"}
                  </motion.button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </dialog>
  );
}
