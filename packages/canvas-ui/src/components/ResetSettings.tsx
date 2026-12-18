import { useEffect, useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { apiFetch } from "../lib/api";

export function ResetSettings() {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (error) cancel.current?.focus();
  }, [error]);

  async function confirm() {
    if (busy) return;
    setBusy(true);
    setError("");
    const response = await apiFetch("api/reset", {
      method: "POST", body: JSON.stringify({ confirm: true })
    });
    const result = await response.json();
    // A successful reset remounts the entire panel.
    if (!response.ok || !result.resetId) {
      setError(result.error || "No se pudo restablecer Riquex Canvas. Vuelve a intentarlo.");
      setBusy(false);
    }
  }

  return (
    <section className="os-squircle rounded-[22px] bg-[var(--cs-surface)] p-5 text-[var(--cs-ink)]">
      <h3 className="text-[14px] font-semibold">Ajustes de fábrica</h3>
      <p className="mt-1 text-xs leading-relaxed text-[var(--cs-ink-2)]">
        Borra los frames de todas las conversaciones y recupera las preferencias iniciales.
      </p>
      <p className="mt-3 text-xs leading-relaxed text-[var(--cs-ink-2)]">
        Copia fuera de Riquex las exportaciones que quieras conservar.
      </p>
      <button type="button" aria-haspopup="dialog"
        onClick={() => { setError(""); dialog.current?.showModal(); }}
        className="mt-4 inline-flex min-h-9 items-center gap-2 rounded-full bg-[var(--cs-surface-high)] px-4 py-2 text-xs font-medium text-[var(--cs-coral)] hover:bg-[var(--cs-surface-highest)]">
        <Trash2 aria-hidden="true" className="size-4 shrink-0" />
        <span>Restablecer<span className="max-sm:sr-only"> Riquex Canvas</span></span>
      </button>
      <dialog ref={dialog} aria-labelledby="reset-title" aria-describedby="reset-scope reset-warning"
        className="os-squircle rq-panel m-auto max-h-[calc(100dvh-32px)] w-[min(384px,calc(100vw-32px))] overflow-auto rounded-[28px] p-5 text-[var(--cs-ink)] backdrop:bg-black/55"
        onKeyDown={e => e.stopPropagation()} onCancel={e => { if (busy) e.preventDefault(); }}>
        <h3 id="reset-title" className="text-[14px] font-semibold">¿Restablecer Riquex Canvas?</h3>
        <p id="reset-scope" className="mt-2 text-xs leading-relaxed text-[var(--cs-ink-2)]">
          Se borrarán los frames y comentarios de todas las conversaciones, junto con las referencias, exportaciones locales, fondos, preferencias y caché de Riquex.
          Tus chats y ajustes de Codex se conservarán.
        </p>
        <p id="reset-warning" className="mt-3 text-xs font-medium">Esta acción no se puede deshacer.</p>
        {error && <p role="alert" className="mt-3 wrap-anywhere text-xs text-[var(--cs-coral)]">{error}</p>}
        <div className="mt-5 flex flex-wrap justify-end gap-2 text-xs font-medium">
          <button ref={cancel} type="button" disabled={busy} onClick={() => dialog.current?.close()}
            className="min-h-9 rounded-full bg-[var(--cs-surface-high)] px-4 py-2 enabled:hover:bg-[var(--cs-surface-highest)]">
            Cancelar
          </button>
          <button type="button" disabled={busy} onClick={confirm} aria-live="polite" style={{ outlineOffset: 2 }}
            className="min-h-9 rounded-full bg-[var(--cs-coral)] px-4 py-2 text-[var(--cs-shell)] enabled:hover:brightness-105 disabled:cursor-wait">
            {busy ? "Borrando…" : "Borrar todo"}
          </button>
        </div>
      </dialog>
    </section>
  );
}
