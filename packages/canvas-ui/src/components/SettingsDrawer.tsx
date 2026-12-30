import { useSideDrawerMotion } from "../hooks/useSideDrawerMotion";
import { BackgroundPicker, DockSurface } from "../features/canvas/CanvasBackground";
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  AppWindow,
  Cat,
  CodeXml,
  Lightbulb,
  PanelsTopLeft,
  Workflow,
  Focus,
  Palette,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X
} from "lucide-react";
import { useSettings } from "../features/shell/selectors";
import { SAVING_SUGGESTION } from "../features/shell/helpGuide";
import { confirmDeleteFrames } from "../features/canvas/deleteFrames";
import type { SettingsCategory } from "../store/canvasStore";
import { apiFetch } from "../lib/api";
import { ACCENT_PRESETS, accentToPreviewHex, hexToAccent } from "../lib/color";
import { NekoAvatar } from "./Neko";
import { SlidingPill } from "./MorphPill";
import { Tooltip } from "./Tooltip";
import { ResetSettings } from "./ResetSettings";

interface SettingsDrawerProps {
  onNewPrototype: () => void;
}

const CATEGORIES: Array<{
  id: SettingsCategory;
  title: string;
  subtitle: string;
  icon: typeof Palette;
}> = [
  {
    id: "appearance",
    title: "Apariencia",
    subtitle: "Color y fondo",
    icon: Palette
  },
  {
    id: "canvas",
    title: "Canvas",
    subtitle: "Gelatina y pines",
    icon: PanelsTopLeft
  },
  {
    id: "neko",
    title: "Neko",
    subtitle: "Reacciones y consejos",
    icon: Cat
  },
  {
    id: "automation",
    title: "Automatización",
    subtitle: "Envíos y revisión",
    icon: Workflow
  },
  {
    id: "frames",
    title: "Frames y Sesión",
    subtitle: "Conversación actual",
    icon: AppWindow
  },
  {
    id: "development",
    title: "Desarrollo",
    subtitle: "Recarga en vivo",
    icon: CodeXml
  },
  {
    id: "reset",
    title: "Restablecer",
    subtitle: "Todas las conversaciones",
    icon: RotateCcw
  }
];

function ColorRange({ label, value, max, gradient, onChange }: {
  label: string;
  value: number;
  max: number;
  gradient?: string;
  onChange: (value: number) => void;
}) {
  const display = value + (max === 100 ? "%" : "\u00b0");
  return (
    <label className="flex flex-col gap-2 text-xs text-[var(--cs-ink-2)]">
      <span className="rq-jelly-caption flex justify-between">
        {label}
        <span className="font-mono tabular-nums text-[var(--cs-ink)]">{display}</span>
      </span>
      <span className="rq-jelly-slider rq-color-slider">
        <span aria-hidden="true" className="rq-jelly-track">
          <span style={{ flexGrow: value, backgroundImage: gradient }} />
          <span className="rq-jelly-handle">
            <span className="rq-jelly-value">{display}</span>
          </span>
          <span style={{ flexGrow: max - value, backgroundImage: gradient }} />
        </span>
        <input type="range" min={0} max={max} value={value} aria-label={label}
          aria-valuetext={display} onChange={e => onChange(e.currentTarget.valueAsNumber)} />
      </span>
    </label>
  );
}

function ToggleSwitch({
  checked,
  onChange,
  ariaLabel,
  describedBy
}: {
  checked: boolean;
  onChange: () => void;
  ariaLabel: string;
  describedBy?: string;
}) {
  const reduced = useReducedMotion();
  const [requested, setRequested] = useState<boolean>();
  const moving = !reduced && requested === checked;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      aria-describedby={describedBy}
      onAnimationEnd={() => setRequested(undefined)}
      onClick={() => {
        setRequested(!checked);
        onChange();
      }}
      className={`flex h-7 w-12 shrink-0 items-center rounded-full p-1 ${moving ? "transition-colors" : ""} ${
        checked ? "bg-[var(--cs-primary)]" : "bg-[var(--cs-surface-highest)]"
      }`}
    >
      <SlidingPill
        index={checked ? 1 : 0}
        moving={moving}
        className="h-5 w-5"
        background={checked ? "var(--cs-on-primary)" : "var(--cs-ink-2)"}
      />
    </button>
  );
}

export function SettingsDrawer({ onNewPrototype }: SettingsDrawerProps) {
  const drawerMotion = useSideDrawerMotion();
  const [dev, setDev] = useState({...window.rqDev});
  useEffect(() => {
    const refresh = () => setDev({...window.rqDev});
    window.addEventListener("rq:dev", refresh);
    return () => window.removeEventListener("rq:dev", refresh);
  }, []);
  const [query, setQuery] = useState("");
  const [checked, setChecked] = useState(() => new Set<string>());

  const {
    translucentUI,
    setTranslucentUI,
    settingsOpen,
    settingsCategory,
    autoRun,
    accentHue,
    accentIntensity,
    jelly, setJelly,
    reviewMode, setReviewMode, saveTokens, setSaveTokens, directMode, setDirectMode,
    showNeko, setShowNeko, nekoLevel, setNekoLevel,
    showPins,
    prototypes,
    activeConversationId,
    useCuratedReferences,
    setSettingsOpen,
    setSettingsCategory,
    setAutoRun,
    setAccent,
    setShowPins,
    setActiveConversationId,
    setUseCuratedReferences,
    requestFocusPrototype,
    setDialog,
    showToast
  } = useSettings();

  const q = query.trim().toLowerCase();
  const currentHex = accentToPreviewHex(accentHue, accentIntensity);

  const filteredPrototypes = useMemo(() => {
    const scoped = activeConversationId
      ? prototypes.filter((p) => p.linkedConversationId === activeConversationId)
      : [];
    if (!q) return scoped;
    return scoped.filter(
      (p) => p.title.toLowerCase().includes(q) || p.id.toLowerCase().includes(q)
    );
  }, [prototypes, activeConversationId, q]);

  useEffect(() => setChecked(new Set()), [activeConversationId, settingsCategory, settingsOpen, q]);
  const available = settingsOpen && settingsCategory === "frames"
    ? filteredPrototypes.filter(p => p.generationStatus !== "generating") : [];
  const marked = available.filter(p => checked.has(p.id)).map(p => p.id);

  const configureChatId = () => {
    setDialog({
      kind: "prompt",
      title: "ID de conversación",
      message: "Déjalo vacío para desvincular.",
      defaultValue: activeConversationId ?? "",
      placeholder: "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
      confirmLabel: "Guardar",
      onSubmit: (next) => {
        setActiveConversationId(next.trim() || null);
        showToast(next.trim() ? "Sesión actualizada" : "Sesión limpiada", "info");
      }
    });
  };

  const toggleAutoReferences = () => {
    const next = !useCuratedReferences;
    setUseCuratedReferences(next);
    void apiFetch("api/references/config", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ useCuratedReferences: next })
    });
  };

  return (
    <AnimatePresence>
      {settingsOpen && (
        <motion.aside
          key="settings-drawer"
          {...drawerMotion}
          className="rq-side-drawer os-squircle pointer-events-auto absolute bottom-[48px] right-0 top-[48px] z-40 flex w-[min(760px,calc(100%-16px))] rounded-l-[38px] p-5"
        >
          <DockSurface />
          <div className="flex h-full w-full flex-col gap-4 overflow-hidden md:flex-row">
            <div className="flex w-full shrink-0 flex-col gap-2.5 md:w-[228px]">
              <div className="flex flex-row gap-1 overflow-x-auto md:flex-col md:overflow-y-auto">
                {CATEGORIES.map(cat => {
                  const Icon = cat.icon;
                  const active = settingsCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSettingsCategory(cat.id)}
                      aria-pressed={active}
                      className={`rq-category os-squircle flex shrink-0 items-center gap-3 rounded-[20px] px-3.5 py-3 text-left transition-colors ${
                        active
                          ? "bg-[var(--cs-secondary-container)] text-[var(--cs-on-secondary)]"
                          : "bg-[var(--cs-surface)] text-[var(--cs-ink)] hover:bg-[var(--cs-surface-high)]"
                      }`}
                    >
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                          active
                            ? "bg-[var(--cs-primary)] text-[var(--cs-on-primary)]"
                            : "bg-[var(--cs-surface-high)] text-[var(--cs-primary)]"
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-[13px] font-semibold">{cat.title}</div>
                        <div className="hidden truncate text-[11px] opacity-75 md:block">{cat.subtitle}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
              <div className="mb-2 flex items-center justify-between gap-2 px-1">
                <h2 className="text-[18px] font-semibold text-[var(--cs-ink)]">
                  {CATEGORIES.find(category => category.id === settingsCategory)?.title}
                </h2>
                <button
                  type="button"
                  aria-label="Cerrar ajustes"
                  onClick={() => setSettingsOpen(false)}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--cs-surface)] text-[var(--cs-ink-2)] hover:bg-[var(--cs-surface-high)] hover:text-[var(--cs-ink)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div key={settingsCategory} className="flex-1 space-y-2 overflow-y-auto pr-1">
                {settingsCategory === "appearance" ? (
                  <>
                    {/* Full OKLCH Custom Color Controls */}
                    <div className="os-squircle rounded-[26px] bg-[var(--cs-surface)] p-5">
                      <div className="mb-4 flex items-center justify-between gap-3">
                        <div>
                          <h3 className="text-[15px] font-semibold tracking-tight text-[var(--cs-ink)]">
                            Color de la interfaz
                          </h3>
                          <p className="mt-0.5 text-[12px] text-[var(--cs-ink-2)]">
                            El color del panel también cambia el pelo y los ojos de Neko.
                          </p>
                        </div>

                        <Tooltip label="Elegir color personalizado" placement="left">
                          <label className="relative flex cursor-pointer items-center gap-2 rounded-full bg-[var(--cs-surface-high)] px-3.5 py-1.5 font-mono text-[12px] text-[var(--cs-ink)] transition hover:bg-[var(--cs-surface-highest)]">
                            <span
                              className="h-4 w-4 rounded-full ring-1 ring-[var(--cs-outline)]"
                              style={{ backgroundColor: "var(--cs-primary)" }}
                            />
                            <span>{currentHex.toUpperCase()}</span>
                            <input
                              type="color"
                              aria-label="Color de la interfaz"
                              value={currentHex}
                              onChange={(e) => {
                                const { hue, intensity } = hexToAccent(e.target.value);
                                setAccent(hue, intensity);
                              }}
                              className="sr-only"
                            />
                          </label>
                        </Tooltip>
                      </div>

                      <div className="space-y-4">
                        <ColorRange label="Tono" max={359} value={accentHue}
                          onChange={hue => setAccent(hue)} />
                        <ColorRange label="Intensidad tonal" max={100} value={accentIntensity}
                          gradient={`linear-gradient(to right, oklch(0.42 0 0), oklch(0.82 0.16 ${accentHue}))`}
                          onChange={intensity => setAccent(accentHue, intensity)} />
                      </div>

                      <div className="mt-4 flex flex-wrap items-center gap-2">
                        {ACCENT_PRESETS.map((preset) => {
                          const isActive =
                            Math.abs(accentHue - preset.hue) <= 4 &&
                            Math.abs(accentIntensity - preset.intensity) <= 6;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => setAccent(preset.hue, preset.intensity)}
                              className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium transition ${
                                isActive
                                  ? "bg-[var(--cs-secondary-container)] text-[var(--cs-on-secondary)] ring-1 ring-[var(--cs-primary)]"
                                  : "bg-[var(--cs-shell)] text-[var(--cs-ink-2)] hover:text-[var(--cs-ink)]"
                              }`}
                            >
                              <span
                                className="h-3 w-3 rounded-full"
                                style={{ backgroundColor: preset.swatch }}
                              />
                              <span>{preset.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="os-squircle space-y-4 rounded-[22px] bg-[var(--cs-surface)] p-5">
                      <BackgroundPicker />
                      <div className="flex items-center justify-between gap-3 border-t border-[var(--cs-surface-high)] pt-4">
                        <span className="text-[13px] font-medium text-[var(--cs-ink)]">Interfaz translúcida</span>
                        <ToggleSwitch checked={translucentUI} onChange={() => setTranslucentUI(!translucentUI)} ariaLabel="Interfaz translúcida" />
                      </div>
                    </div>
                  </>
                ) : settingsCategory === "canvas" ? (
                  <>
                    <div className="os-squircle space-y-4 rounded-[22px] bg-[var(--cs-surface)] p-5">
                      <label className="flex flex-col gap-2 text-[13px] font-medium text-[var(--cs-ink)]">
                        <span className="rq-jelly-caption flex justify-between">Gelatina al mover frames
                          <span className="text-[var(--cs-primary)]">{jelly}%</span>
                        </span>
                        <span className="rq-jelly-slider">
                          <span aria-hidden="true" className="rq-jelly-track">
                            <span style={{ flexGrow: jelly }} />
                            <span className="rq-jelly-handle">
                              <span className="rq-jelly-value">{jelly}</span>
                            </span>
                            <span style={{ flexGrow: 100 - jelly }} />
                          </span>
                          <input type="range" min="0" max="100" step="5" value={jelly}
                            aria-label="Intensidad de gelatina" aria-valuetext={jelly ? jelly + "%" : "Desactivada"}
                            onChange={e => setJelly(e.currentTarget.valueAsNumber)} />
                        </span>
                      </label>
                    </div>
                    <div className="os-squircle space-y-4 rounded-[22px] bg-[var(--cs-surface)] p-5">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <div className="text-[13px] font-medium text-[var(--cs-ink)]">Mostrar pines sobre el canvas</div>
                          <div className="text-[11px] text-[var(--cs-ink-2)]">Oculta los números para ver el diseño limpio</div>
                        </div>
                        <ToggleSwitch
                          checked={showPins}
                          onChange={() => setShowPins(!showPins)}
                          ariaLabel="Mostrar pines"
                        />
                      </div>
                    </div>
                  </>
                ) : settingsCategory === "neko" ? (
                  <>
                    <div className="os-squircle flex items-center justify-between gap-3 rounded-[22px] bg-[var(--cs-surface)] p-5">
                      <div className="text-[13px] font-medium text-[var(--cs-ink)]">Mostrar a Neko sobre el chat</div>
                      <ToggleSwitch checked={showNeko} onChange={() => setShowNeko(!showNeko)} ariaLabel="Mostrar a Neko sobre el chat" />
                    </div>
                    {showNeko && <div className="os-squircle rounded-[22px] bg-[var(--cs-surface)] p-4">
                      <div className="relative mb-4 flex min-h-20 items-center justify-end gap-3 os-squircle rounded-2xl bg-[var(--cs-shell)] pr-2 pl-3 max-[370px]:flex-col max-[370px]:gap-1 max-[370px]:pt-2">
                        {nekoLevel !== "silent" && <p className="os-squircle rounded-[18px_18px_5px_18px] bg-[var(--cs-secondary-container)] px-3 py-2 text-xs text-[var(--cs-on-secondary)]">
                          {nekoLevel === "balanced" ? "Pulsa C para comentar un elemento." : "¡Gemelos! ¿Probamos otra idea en la copia?"}
                        </p>}
                        <NekoAvatar key={nekoLevel} preview mood={nekoLevel === "silent" ? "sleep" : nekoLevel === "balanced" ? "alert" : "sent"} />
                      </div>
                      <h3 className="mb-3 px-1 text-[13px] font-semibold text-[var(--cs-ink)]">Nivel de participación</h3>
                      <div role="group" aria-label="Nivel de participación" className="space-y-1">
                        {([
                          ["silent", "Silencioso", "Solo gestos y animaciones."],
                          ["balanced", "Equilibrado", "Progreso de la revisión, consejos y atajos útiles."],
                          ["expressive", "Expresivo", "Todo lo anterior, más comentarios y reacciones al trabajar."]
                        ] as const).map(([value, label, detail]) => (
                          <button type="button" key={value} aria-pressed={nekoLevel === value} onClick={() => setNekoLevel(value)}
                            className={"flex w-full items-center gap-3 os-squircle rounded-2xl px-4 py-3 text-left transition-colors " + (nekoLevel === value
                              ? "bg-[var(--cs-secondary-container)] text-[var(--cs-on-secondary)]"
                              : "bg-[var(--cs-surface-high)] text-[var(--cs-ink)] hover:bg-[var(--cs-surface-highest)]")}>
                            <span className={"size-4 shrink-0 rounded-full border-[var(--cs-primary)] motion-safe:transition-[border-width] " + (nekoLevel === value ? "border-[5px]" : "border-2 opacity-60")} />
                            <span><span className="block text-[13px] font-medium">{label}</span>
                              <span className="block text-xs opacity-80">{detail}</span></span>
                          </button>
                        ))}
                      </div>
                    </div>}
                  </>
                ) : settingsCategory === "automation" ? (
                  <>
                    <div className="os-squircle space-y-4 rounded-[22px] bg-[var(--cs-surface)] p-5">
                      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
                        <div className="text-[13px] font-medium text-[var(--cs-ink)]">Modo directo</div>
                        <div className="col-start-2 row-start-1 min-[429px]:row-span-2">
                          <ToggleSwitch checked={directMode} onChange={() => setDirectMode(!directMode)}
                            ariaLabel="Modo directo" describedBy="rq-direct-help" />
                        </div>
                        <p id="rq-direct-help" className="text-xs text-[var(--cs-ink-2)] max-[428px]:col-span-2">
                          {directMode
                            ? "Codex entrega el diseño en el lienzo sin revisión automática. Tus otros ajustes se conservan."
                            : "Codex diseña sin planificación ni revisión automática. Solo usa las referencias que eliges."}
                        </p>
                      </div>
                      {!directMode && (
                        <>
                          <div className="h-px bg-[var(--cs-outline)]/40" />
                          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
                            <div className="text-[13px] font-medium text-[var(--cs-ink)]">Ahorrar tokens</div>
                            <div className="col-start-2 row-start-1 min-[429px]:row-span-2">
                              <ToggleSwitch
                                checked={saveTokens}
                                onChange={() => setSaveTokens(!saveTokens)}
                                ariaLabel="Ahorrar tokens"
                                describedBy="rq-save-tokens-help rq-saving-tip"
                              />
                            </div>
                            <p id="rq-save-tokens-help" className="text-xs text-[var(--cs-ink-2)] max-[428px]:col-span-2">
                              Envía menos datos a Codex y conserva la revisión que elijas.
                            </p>
                            <p id="rq-saving-tip" className="col-span-2 mt-2 text-xs text-[var(--cs-ink-2)]">
                              <span className="mb-1 flex items-center gap-1.5 font-medium text-[var(--cs-primary)]">
                                <Lightbulb aria-hidden="true" size={14} />
                                {saveTokens && reviewMode === "balanced" ? "Sugerencia activa" : "Sugerencia"}
                              </span>
                              {SAVING_SUGGESTION}
                            </p>
                          </div>
                          <div className="h-px bg-[var(--cs-outline)]/40" />
                          <div role="group" aria-label="Revisión automática" className="space-y-2">
                            <div className="text-[13px] font-medium text-[var(--cs-ink)]">Revisión automática de frames</div>
                            <div className="grid grid-cols-2 gap-2">
                              {([["economy","Económica"],["balanced","Equilibrada"],["full","Exhaustiva"],["off","Desactivada"]] as const).map(([mode,label]) =>
                                <button key={mode} type="button" aria-pressed={reviewMode === mode} onClick={() => setReviewMode(mode)}
                                  className={"os-squircle rounded-xl py-2 text-xs font-medium transition-colors hover:brightness-125 " + (reviewMode === mode
                                    ? "bg-[var(--cs-primary)] text-[var(--cs-on-primary)]"
                                    : "bg-[var(--cs-surface-highest)] text-[var(--cs-ink)]")}>{label}</button>)}
                            </div>
                            <p className="text-xs text-[var(--cs-ink-2)]">{{economy:"Revisa una imagen pequeña del diseño y hace pruebas rápidas.",balanced:"Revisa el diseño y prueba cómo funciona. Vuelve a mirarlo tras cada corrección.",full:"Prueba más tamaños y situaciones. Puede tomar hasta cuatro capturas si hay correcciones.",off:"Guarda directamente, sin revisión automática."}[reviewMode]}</p>
                          </div>
                        </>
                      )}
                    </div>
                    <div className="os-squircle space-y-4 rounded-[22px] bg-[var(--cs-surface)] p-5">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <div className="text-[13px] font-medium text-[var(--cs-ink)]">Enviar comentarios al instante</div>
                          <div className="text-[11px] text-[var(--cs-ink-2)]">
                            {autoRun
                              ? "Codex recibe cada comentario y respuesta al guardarlos. Los pendientes siguen en el lote."
                              : "Los comentarios y respuestas se guardan en este chat. Puedes enviarlos juntos o por separado."}
                          </div>
                        </div>
                        <ToggleSwitch
                          checked={autoRun}
                          onChange={() => setAutoRun(!autoRun)}
                          ariaLabel="Enviar comentarios al instante"
                        />
                      </div>

                      {!directMode && (
                        <>
                          <div className="h-px bg-[var(--cs-outline)]/40" />

                          <div className="flex items-center justify-between gap-3">
                            <div>
                              <div className="text-[13px] font-medium text-[var(--cs-ink)]">Inyectar referencias automáticamente</div>
                              <div className="text-[11px] text-[var(--cs-ink-2)]">
                                Sugiere ejemplos de tu biblioteca con cada pedido. Puedes desactivar las sugerencias y elegirlos tú.
                              </div>
                            </div>
                            <ToggleSwitch
                              checked={useCuratedReferences}
                              onChange={toggleAutoReferences}
                              ariaLabel="Inyectar referencias automáticamente"
                            />
                          </div>
                        </>
                      )}
                    </div>
                  </>
                ) : settingsCategory === "reset" ? (
                  <ResetSettings />
                ) : settingsCategory === "development" ? (
                  <>
                    <div className="os-squircle space-y-4 rounded-[22px] bg-[var(--cs-surface)] p-5">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-[13px] font-medium text-[var(--cs-ink)]">Modo desarrollador</div>
                          <div className="text-[11px] break-words text-[var(--cs-ink-2)]">{dev.status}</div>
                        </div>
                        <ToggleSwitch checked={dev.enabled} onChange={dev.toggle} ariaLabel="Modo desarrollador" />
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="os-squircle flex items-center justify-between gap-3 rounded-[22px] bg-[var(--cs-surface)] p-4">
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-semibold text-[var(--cs-ink)]">Conversación activa</div>
                        <code className="block truncate font-mono text-[11px] text-[var(--cs-ink-2)]">
                          {activeConversationId || "Sin vincular"}
                        </code>
                      </div>
                      <button
                        type="button"
                        onClick={configureChatId}
                        className="shrink-0 rounded-full bg-[var(--cs-surface-high)] px-3 py-1.5 text-[11.5px] font-medium text-[var(--cs-ink)] hover:bg-[var(--cs-surface-highest)]"
                      >
                        Cambiar ID
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-full bg-[var(--cs-surface)] px-3.5">
                        <Search className="h-3.5 w-3.5 text-[var(--cs-ink-3)]" />
                        <input
                          type="text"
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                          placeholder="Buscar frame…"
                          className="w-full bg-transparent text-[12px] text-[var(--cs-ink)] placeholder-[var(--cs-ink-3)] outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSettingsOpen(false);
                          onNewPrototype();
                        }}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--cs-primary)] px-3.5 text-[11.5px] font-medium text-[var(--cs-on-primary)]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Nuevo</span>
                      </button>
                    </div>

                    {available.length > 0 && (
                      <div className="flex min-h-8 flex-wrap items-center justify-between gap-1 pl-3.5 text-[12px] font-medium">
                        <label className="flex min-h-8 cursor-pointer items-center gap-2 text-[var(--cs-ink)]">
                          <input type="checkbox" className="size-4 accent-[var(--cs-primary)]"
                            aria-label={q ? "Todos los resultados" : "Seleccionar todos"}
                            checked={marked.length === available.length}
                            ref={el => { if (el) el.indeterminate = marked.length > 0 && marked.length < available.length; }}
                            onChange={e => setChecked(new Set(e.target.checked ? available.map(p => p.id) : []))} />
                          {q ? `Resultados (${available.length})` : `Todos (${available.length})`}
                        </label>
                        {marked.length > 0 && (
                          <button type="button" onClick={() => confirmDeleteFrames(marked)}
                            className="inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 text-[var(--cs-coral)] hover:bg-[var(--cs-surface-high)]">
                            <Trash2 className="size-3.5" />Eliminar ({marked.length})
                          </button>
                        )}
                      </div>
                    )}
                    <div className="space-y-1.5">
                      {filteredPrototypes.map((p) => (
                        <div
                          key={p.id}
                          className="os-squircle flex items-center justify-between gap-2 rounded-[18px] bg-[var(--cs-surface)] px-3.5 py-2.5"
                        >
                          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                            <input type="checkbox" aria-label={`Seleccionar ${p.title}`}
                              className="size-4 shrink-0 accent-[var(--cs-primary)]"
                              disabled={p.generationStatus === "generating"} checked={checked.has(p.id)}
                              onChange={() => setChecked(previous => {
                                const next = new Set(previous);
                                if (next.has(p.id)) next.delete(p.id);
                                else next.add(p.id);
                                return next;
                              })} />
                            <span className="min-w-0">
                              <span className="block truncate text-[12.5px] font-medium text-[var(--cs-ink)]">{p.title}</span>
                              <span className="block truncate text-[10.5px] text-[var(--cs-ink-2)]">
                                {p.viewport} · {p.width}×{p.height}
                              </span>
                            </span>
                          </label>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              title="Centrar"
                              onClick={() => {
                                setSettingsOpen(false);
                                requestFocusPrototype(p.id);
                              }}
                              className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--cs-ink-2)] hover:bg-[var(--cs-surface-high)] hover:text-[var(--cs-ink)]"
                            >
                              <Focus className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Eliminar"
                              onClick={() => confirmDeleteFrames([p.id])}
                              className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--cs-ink-3)] hover:bg-[var(--cs-surface-high)] hover:text-[var(--cs-coral)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
