import { Wand2, Bookmark, X } from "lucide-react";
import { MorphPill, PillGroup } from "../../components/MorphPill";
import { Tooltip } from "../../components/Tooltip";
import type { Prompt } from "./usePrompt";

export function PromptFields({ prompt }: { prompt: Prompt }) {
  const {
    isSlashMode, matchingCommands, executeImpeccableCommand, slashRest, pinnedRefObjects,
    referenceMode, setReferenceMode, togglePinnedReference, attachments, removeAttachment, textareaRef,
    text, setText, addImageFiles, handleSubmit, targetMenuOpen, setTargetMenuOpen, setLauncherOpen,
    explicitEditProto, linkedPrototypes
  } = prompt;
  return (
    <>
      {/* Optional Impeccable slash command suggestions */}
      {isSlashMode && matchingCommands.length > 0 && (
        <div className="os-squircle flex flex-col gap-0.5 rounded-[16px] bg-[var(--cs-surface)] p-1.5">
          {matchingCommands.map((cmd) => (
            <button
              key={cmd.id}
              type="button"
              onClick={() => void executeImpeccableCommand(cmd.id, slashRest)}
              className="os-squircle flex items-center justify-between gap-2 rounded-[10px] px-2.5 py-1.5 text-left transition hover:bg-[var(--cs-surface-high)]"
            >
              <div className="flex min-w-0 items-center gap-2">
                <Wand2 className="h-3 w-3 shrink-0 text-[var(--cs-primary)]" />
                <code className="font-mono text-[11px] font-semibold text-[var(--cs-primary)]">
                  /{cmd.id}
                </code>
                <span className="truncate text-[11px] text-[var(--cs-ink-2)]">
                  {cmd.shortDesc}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Pinned References from Biblioteca de Buen Gusto + Faithful/Inspire Mode Toggle */}
      {pinnedRefObjects.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <PillGroup label="Modo de referencia" value={referenceMode} className="inline-flex h-6 items-center rounded-full bg-[var(--cs-surface)] p-0.5 text-[10px] font-semibold">
            <Tooltip
              label="Modo Fiel"
              description="Lee la captura Retina, Google Fonts, tokens reales y skeleton.html para replicar con máxima fidelidad."
              placement="top"
            >
              <button
                type="button"
                onClick={() => setReferenceMode("faithful")}
                aria-pressed={referenceMode === "faithful"}
                className={`relative h-5 rounded-full px-2 transition ${
                  referenceMode === "faithful"
                    ? "text-[var(--cs-on-primary)]"
                    : "text-[var(--cs-ink-2)] hover:text-[var(--cs-ink)]"
                }`}
              >
                {referenceMode === "faithful" && <MorphPill />}
                Fiel
              </button>
            </Tooltip>
            <Tooltip
              label="Modo Inspiración"
              description="Toma ritmo, proporciones y jerarquía adaptando paleta y marca."
              placement="top"
            >
              <button
                type="button"
                onClick={() => setReferenceMode("inspire")}
                aria-pressed={referenceMode === "inspire"}
                className={`relative h-5 rounded-full px-2 transition ${
                  referenceMode === "inspire"
                    ? "text-[var(--cs-on-primary)]"
                    : "text-[var(--cs-ink-2)] hover:text-[var(--cs-ink)]"
                }`}
              >
                {referenceMode === "inspire" && <MorphPill />}
                Inspiración
              </button>
            </Tooltip>
          </PillGroup>

          {pinnedRefObjects.map((ref) => (
            <span
              key={ref.id}
              className="inline-flex h-6 max-w-[200px] items-center gap-1 rounded-full bg-[var(--cs-surface)] pl-2 pr-1 text-[10.5px] font-medium text-[var(--cs-ink)]"
            >
              <Bookmark className="h-2.5 w-2.5 shrink-0 text-[var(--cs-primary)]" />
              <span className="truncate">{ref.title}</span>
              <button
                type="button"
                aria-label={`Quitar referencia ${ref.title}`}
                onClick={() => togglePinnedReference(ref.id)}
                className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[var(--cs-ink-3)] hover:bg-[var(--cs-surface-high)] hover:text-[var(--cs-ink)]"
              >
                <X className="h-2.5 w-2.5" />
              </button>
            </span>
          ))}
        </div>
      )}

      {attachments.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {attachments.map((att) => (
            <div
              key={att.id}
              className="group relative h-12 w-12 overflow-hidden os-squircle rounded-[12px] bg-[var(--cs-surface)]"
            >
              <img
                src={att.dataUrl}
                alt={att.name}
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                onClick={() => removeAttachment(att.id)}
                aria-label="Quitar imagen"
                className="absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-black/70 text-white opacity-0 transition group-hover:opacity-100 focus-visible:opacity-100"
              >
                <X className="h-2.5 w-2.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="rq-field rq-writing-area">
        <textarea
          ref={textareaRef}
          aria-label="Instrucciones para Codex"
          rows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onPaste={(e) => {
            const files = Array.from(e.clipboardData.items)
              .filter((item) => item.type.startsWith("image/"))
              .map((item) => item.getAsFile())
              .filter((f): f is File => Boolean(f));
            if (files.length > 0) {
              e.preventDefault();
              void addImageFiles(files);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void handleSubmit();
            } else if (e.key === "Escape") {
              if (targetMenuOpen) {
                setTargetMenuOpen(false);
              } else {
                setLauncherOpen(false);
              }
            }
          }}
          placeholder={
            prompt.directMode
              ? (explicitEditProto ? `¿Qué quieres cambiar en «${explicitEditProto.title}»?` : "¿Qué quieres diseñar?")
              : explicitEditProto
                ? `¿Qué quieres cambiar en "${explicitEditProto.title}"? (o usa /polish, /audit)…`
                : linkedPrototypes.length > 0
                  ? "Describe un cambio o pide un nuevo diseño (la IA decide)…"
                  : "Describe la página o dashboard (puedes pegar imágenes o usar /comandos)…"
          }
          className="rq-composer-input block w-full resize-none bg-transparent text-[12.5px] leading-relaxed text-[var(--cs-ink)] placeholder-[var(--cs-ink-3)] outline-none"
        />
      </div>
    </>
  );
}
