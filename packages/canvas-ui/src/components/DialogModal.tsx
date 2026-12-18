import { useEffect, useRef, useState } from "react";
import { NekoAvatar } from "./Neko";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { X } from "lucide-react";
import { useCanvasStore } from "../store/canvasStore";
import { M3_EASE_EFFECTS, M3_SPRING_SPATIAL } from "../lib/motion";

function NekoConfirm({ message, cancel, confirm }: { message: string; cancel: () => void; confirm: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    const element = ref.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog ref={ref} aria-labelledby="neko-question" onCancel={cancel}
      onKeyDown={e => e.stopPropagation()}
      onClick={e => { if (e.target === e.currentTarget) cancel(); }}
      className="m-auto w-[min(360px,96vw)] overflow-visible bg-transparent px-2 pb-20 backdrop:bg-black/45">
      <motion.div initial={reduced ? false : { scale: .8, y: 18, borderRadius: '48% 35% 50% 30%' }}
        animate={{ scale: 1, y: 0, borderRadius: '42px 55px 38px 50px' }}
        transition={M3_SPRING_SPATIAL}
        className="relative origin-[72%_100%] rq-neko-question px-7 py-6 text-center text-[var(--cs-ink)] shadow-xl">
        <p id="neko-question" className="max-h-[40vh] overflow-auto text-sm font-medium wrap-anywhere">{message}</p>
        <div className="mt-5 flex justify-center gap-2 text-[13px] font-medium">
          <button type="button" onClick={cancel} className="rounded-full bg-[var(--cs-surface-high)] px-4 py-2 hover:bg-[var(--cs-surface-highest)]">Cancelar</button>
          <button type="button" onClick={confirm} className="rounded-full bg-[var(--cs-coral)] px-4 py-2 text-[#1a0b0b] hover:brightness-105">Eliminar</button>
        </div>
      </motion.div>
      <div className="relative translate-y-20"><NekoAvatar speaking mood="alert" /></div>
    </dialog>
  );
}

export function DialogModal() {
  const dialog = useCanvasStore((s) => s.dialog);
  const setDialog = useCanvasStore((s) => s.setDialog);
  const [value, setValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelBtnRef = useRef<HTMLButtonElement>(null);
  const confirmBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!dialog) return;
    const trigger = document.activeElement;
    setValue(dialog.kind === "prompt" ? dialog.defaultValue ?? "" : "");
    const timer = window.setTimeout(() => {
      if (dialog.kind === "prompt") {
        inputRef.current?.focus();
        inputRef.current?.select();
      } else if (dialog.danger) {
        cancelBtnRef.current?.focus();
      } else {
        confirmBtnRef.current?.focus();
      }
    }, 20);
    return () => {
      window.clearTimeout(timer);
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [dialog]);

  const close = () => setDialog(null);

  const showNeko = useCanvasStore(s => s.showNeko && s.nekoLevel !== "silent");
  if (showNeko && dialog?.kind === "confirm" && dialog.neko) {
    return <NekoConfirm message={dialog.message ?? dialog.title} cancel={close}
      confirm={() => { close(); dialog.onConfirm(); }} />;
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dialog) return;
    const current = dialog;
    close();
    if (current.kind === "confirm") {
      current.onConfirm();
    } else {
      current.onSubmit(value);
    }
  };

  return (
    <AnimatePresence>
      {dialog && (
        <motion.div
          key="dialog-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={M3_EASE_EFFECTS}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) close();
          }}
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/55 p-4"
        >
          <motion.form
            key="dialog-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="rq-dialog-title"
            aria-describedby={dialog.message ? "rq-dialog-message" : undefined}
            initial={{ opacity: 0, scale: 0.92, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 8 }}
            transition={M3_SPRING_SPATIAL}
            onSubmit={handleSubmit}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Escape") close();
              if (e.key === "Tab") {
                const first = e.currentTarget.querySelector("button");
                const last = confirmBtnRef.current;
                if (e.shiftKey ? e.target === first : e.target === last) {
                  e.preventDefault();
                  (e.shiftKey ? last : first)?.focus();
                }
              }
            }}
            className="os-squircle w-full max-w-sm overflow-hidden rounded-[28px] rq-panel p-5"
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <h3 id="rq-dialog-title" className="text-[14px] font-medium text-[var(--cs-ink)]">{dialog.title}</h3>
              <button
                type="button"
                aria-label="Cerrar"
                onClick={close}
                className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--cs-ink-2)] transition hover:bg-[var(--cs-surface-high)] hover:text-[var(--cs-ink)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {dialog.message && (
              <p id="rq-dialog-message" className="mb-4 max-h-[40vh] overflow-auto text-[12px] leading-relaxed wrap-anywhere text-[var(--cs-ink-2)]">
                {dialog.message}
              </p>
            )}

            {dialog.kind === "prompt" && (
              <input
                ref={inputRef}
                type="text"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder={dialog.placeholder}
                className="os-squircle mb-4 w-full rounded-[16px] border border-transparent bg-[var(--cs-surface)] px-3.5 py-2.5 text-[12.5px] text-[var(--cs-ink)] placeholder-[var(--cs-ink-3)] outline-none"
              />
            )}

            <div className="flex justify-end gap-2">
              <button
                ref={cancelBtnRef}
                type="button"
                onClick={close}
                className="rounded-full bg-[var(--cs-surface-high)] px-4 py-2 text-[12px] font-medium text-[var(--cs-ink)] transition hover:bg-[var(--cs-surface-highest)]"
              >
                Cancelar
              </button>
              <motion.button
                whileTap={{ scale: 0.94 }}
                ref={confirmBtnRef}
                type="submit"
                className={`rounded-full px-4 py-2 text-[12px] font-medium transition ${
                  dialog.kind === "confirm" && dialog.danger
                    ? "bg-[var(--cs-coral)] text-[#1a0b0b] hover:brightness-105"
                    : "bg-[var(--cs-primary)] text-[var(--cs-on-primary)] hover:brightness-105"
                }`}
              >
                {dialog.confirmLabel || (dialog.kind === "confirm" ? "Confirmar" : "Guardar")}
              </motion.button>
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
