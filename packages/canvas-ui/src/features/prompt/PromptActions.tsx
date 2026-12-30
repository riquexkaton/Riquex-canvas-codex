import { useLayoutEffect, useRef } from "react";
import { motion } from "motion/react";
import {
  Sparkles, Check, Plus, AppWindow, ImagePlus, ChevronDown, X, Monitor, Smartphone,
  MousePointerClick, Layers, ArrowUp
} from "lucide-react";
import { Tooltip } from "../../components/Tooltip";
import type { Prompt } from "./usePrompt";

function InteractionLabel({ interactive, children }: { interactive: boolean; children: React.ReactNode }) {
  const label = useRef<HTMLSpanElement>(null);
  const previous = useRef(interactive);
  useLayoutEffect(() => {
    if (previous.current !== interactive) label.current?.classList.add("rq-inline-switch");
    previous.current = interactive;
  }, [interactive]);
  return (
    <span ref={label} key={String(interactive)} className="flex items-center gap-1.5">
      {children}
    </span>
  );
}

export function PromptActions({ prompt }: { prompt: Prompt }) {
  const {
    targetMenuOpen, linkedPrototypes, setManualTargetId, setIntentMode, setTargetMenuOpen, textareaRef,
    intentMode, explicitEditProto, addImageFiles, selectedProto, viewport, setViewport, interactive,
    setInteractive, text, attachments, sending
  } = prompt;
  const fileInputRef = useRef<HTMLInputElement>(null);
  return (
    <>
      {/* Inline borderless target switcher (Auto · IA decide / Crear nuevo frame / Frame específico) */}
      {targetMenuOpen && linkedPrototypes.length > 0 && (
        <div className="os-squircle flex max-h-[180px] flex-col gap-0.5 overflow-y-auto rounded-[18px] rq-floating-menu p-1.5">
          <button
            type="button"
            onClick={() => {
              setManualTargetId(null);
              setIntentMode("auto");
              setTargetMenuOpen(false);
              textareaRef.current?.focus();
            }}
            className={`os-squircle flex items-center justify-between gap-2 rounded-[11px] px-2.5 py-1.5 text-left text-[11px] font-medium transition ${
              intentMode === "auto"
                ? "bg-[var(--cs-secondary-container)] text-[var(--cs-on-secondary)]"
                : "text-[var(--cs-ink)] hover:bg-[var(--cs-surface-highest)]"
            }`}
          >
            <span className="flex items-center gap-2">
              <Sparkles className="h-3 w-3 shrink-0 text-[var(--cs-primary)]" />
              <span>Auto (la IA decide)</span>
            </span>
            {intentMode === "auto" && <Check className="h-3 w-3 shrink-0" />}
          </button>

          <button
            type="button"
            onClick={() => {
              setManualTargetId(null);
              setIntentMode("create");
              setTargetMenuOpen(false);
              textareaRef.current?.focus();
            }}
            className={`os-squircle flex items-center justify-between gap-2 rounded-[11px] px-2.5 py-1.5 text-left text-[11px] font-medium transition ${
              intentMode === "create"
                ? "bg-[var(--cs-secondary-container)] text-[var(--cs-on-secondary)]"
                : "text-[var(--cs-ink)] hover:bg-[var(--cs-surface-highest)]"
            }`}
          >
            <span className="flex items-center gap-2">
              <Plus className="h-3 w-3 shrink-0 text-[var(--cs-primary)]" />
              <span>Crear nuevo frame</span>
            </span>
            {intentMode === "create" && <Check className="h-3 w-3 shrink-0" />}
          </button>

          {linkedPrototypes.map((p) => {
            const isTarget = intentMode === "edit" && explicitEditProto?.id === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setManualTargetId(p.id);
                  setIntentMode("edit");
                  setTargetMenuOpen(false);
                  textareaRef.current?.focus();
                }}
                className={`os-squircle flex items-center justify-between gap-2 rounded-[11px] px-2.5 py-1.5 text-left text-[11px] font-medium transition ${
                  isTarget
                    ? "bg-[var(--cs-secondary-container)] text-[var(--cs-on-secondary)]"
                    : "text-[var(--cs-ink)] hover:bg-[var(--cs-surface-highest)]"
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <AppWindow className="h-3 w-3 shrink-0 text-[var(--cs-primary)]" />
                  <span className="truncate">{p.title}</span>
                  <span className="shrink-0 font-mono text-[9.5px] opacity-65">
                    {p.viewport}
                  </span>
                </span>
                {isTarget && <Check className="h-3 w-3 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 max-[428px]:gap-1">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files) void addImageFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <Tooltip label="Adjuntar imagen de referencia" placement="top">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex h-7 items-center gap-1.5 rounded-full bg-[var(--cs-surface)] px-2.5 text-[11px] font-medium text-[var(--cs-ink-2)] transition hover:bg-[var(--cs-surface-high)] hover:text-[var(--cs-ink)]"
            >
              <ImagePlus className="h-3.5 w-3.5" />
              <span>Imagen</span>
            </button>
          </Tooltip>

          {intentMode === "edit" ? (
            <div className="flex h-7 max-w-[min(260px,100%)] items-center gap-0.5 rounded-full bg-[var(--cs-secondary-container)] pl-2.5 pr-1 text-[11px] font-medium text-[var(--cs-on-secondary)]">
              <button
                type="button"
                onClick={() => setTargetMenuOpen((v) => !v)}
                className="flex min-w-0 items-center gap-1"
              >
                <span className="truncate">{explicitEditProto ? `Editando: ${explicitEditProto.title}` : "Frame no disponible"}</span>
                <ChevronDown className="h-3 w-3 shrink-0 opacity-75" />
              </button>
              <button
                type="button"
                title="Volver a modo Auto (la IA decide)"
                onClick={() => {
                  setManualTargetId(null);
                  setIntentMode("auto");
                  setTargetMenuOpen(false);
                }}
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full hover:bg-[var(--cs-primary)]/20"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ) : (
            <>
              {linkedPrototypes.length > 0 && (
                <Tooltip
                  label={
                    intentMode === "create"
                      ? "Destino: crear nuevo frame"
                      : "Destino: la IA decide crear o modificar"
                  }
                  description="Clic para elegir un frame específico o forzar nuevo frame"
                  placement="top"
                >
                  <button
                    type="button"
                    onClick={() => setTargetMenuOpen((v) => !v)}
                    className={`flex h-7 max-w-[180px] items-center gap-1 rounded-full px-2.5 text-[10.5px] font-medium transition ${
                      intentMode === "create"
                        ? "bg-[var(--cs-secondary-container)] text-[var(--cs-on-secondary)]"
                        : "bg-[var(--cs-surface)] text-[var(--cs-ink-2)] hover:bg-[var(--cs-surface-high)] hover:text-[var(--cs-ink)]"
                    }`}
                  >
                    {intentMode === "create" ? (
                      <Plus className="h-3 w-3 shrink-0 text-[var(--cs-primary)]" />
                    ) : (
                      <Sparkles className="h-3 w-3 shrink-0 text-[var(--cs-primary)]" />
                    )}
                    <span className="truncate">
                      {intentMode === "create"
                        ? "Nuevo"
                        : selectedProto
                          ? `Auto · ${selectedProto.title}`
                          : "Auto"}
                    </span>
                    <ChevronDown className="h-3 w-3 shrink-0 opacity-70" />
                  </button>
                </Tooltip>
              )}

              <div role="group" aria-label="Dispositivo" className="rq-device-picker" data-active={viewport}>
                {(["desktop", "mobile"] as const).map(device => {
                  const Icon = device === "desktop" ? Monitor : Smartphone;
                  const label = device === "desktop" ? "Desktop" : "Mobile";
                  const content = <><Icon className="h-3 w-3" />{label}</>;
                  return (
                    <button key={device} type="button" aria-pressed={viewport === device}
                      onClick={() => setViewport(device)}>
                      <span>{content}</span>
                      <span aria-hidden="true">{content}</span>
                    </button>
                  );
                })}
              </div>

              <Tooltip
                label={interactive ? "Modo interactivo" : "Modo estático (página completa)"}
                description={
                  interactive
                    ? "Viewport fijo con scroll e interacciones. Clic para cambiar a página completa."
                    : "Muestra toda la página completa en el canvas sin scroll interno."
                }
                placement="top"
              >
                <button
                  type="button"
                  onClick={() => setInteractive(!interactive)}
                  aria-pressed={interactive} className={`flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[10.5px] font-medium transition ${
                    interactive
                      ? "bg-[var(--cs-surface)] text-[var(--cs-ink-2)] hover:bg-[var(--cs-surface-high)] hover:text-[var(--cs-ink)]"
                      : "bg-[var(--cs-secondary-container)] text-[var(--cs-on-secondary)]"
                  }`}
                >
                <InteractionLabel interactive={interactive}>
                  {interactive ? (
                    <MousePointerClick className="h-3 w-3" />
                  ) : (
                    <Layers className="h-3 w-3" />
                  )}
                  <span>{interactive ? "Interactivo" : "Estático"}</span>
                </InteractionLabel>
              </button>
              </Tooltip>
            </>
          )}
          {prompt.directMode && (
            <span id="rq-direct-status" className="shrink-0 px-1 text-[11px] font-medium text-[var(--cs-primary)]">
              Directo<span className="sr-only">, entrega sin revisión automática</span>
            </span>
          )}
        </div>

        <motion.button
          whileTap={{ scale: 0.9 }}
          type="submit"
          aria-label="Enviar a Codex"
          aria-describedby={prompt.directMode ? "rq-direct-status" : undefined}
          disabled={(!text.trim() && attachments.length === 0) || sending}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--cs-primary)] text-[var(--cs-on-primary)] transition hover:brightness-105 disabled:opacity-35"
        >
          <ArrowUp className="h-3.5 w-3.5 stroke-[2.4]" />
        </motion.button>
      </div>
    </>
  );
}
