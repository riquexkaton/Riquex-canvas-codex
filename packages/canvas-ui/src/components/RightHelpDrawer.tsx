import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Play, Search, X } from "lucide-react";
import { IMPECCABLE_COMMANDS, isReadOnlyImpeccableCommand, type ImpeccableCommand, type ImpeccableCommandInfo } from "@riquex/shared";
import { DockSurface } from "../features/canvas/CanvasBackground";
import { HELP_TOPICS, type GuideItem } from "../features/shell/helpGuide";
import { GuideList, GuidePreview } from "../features/shell/help/GuideImages";
import { useHelp } from "../features/shell/selectors";
import { useSideDrawerMotion } from "../hooks/useSideDrawerMotion";
import { apiFetch } from "../lib/api";
import { CaelestiaSelect, type CaelestiaSelectOption } from "./CaelestiaSelect";

type CommandFilter = "all" | ImpeccableCommandInfo["category"];

const TOPIC_OPTIONS = HELP_TOPICS.map(({ id, title }) => ({ value: id, label: title }));
const HELP_SELECT = "shrink-0 aria-[expanded=false]:not-hover:bg-[var(--cs-surface)]";
const COMMAND_FILTERS: CaelestiaSelectOption<CommandFilter>[] = [
  { value: "all", label: "Todos los comandos" },
  { value: "evaluate", label: "Revisar sin editar" },
  { value: "refine", label: "Pulir el diseño" },
  { value: "enhance", label: "Estilo y movimiento" },
  { value: "fix", label: "Uso y velocidad" },
  { value: "build", label: "Crear y comparar" }
];

function normalize(text: string) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();
}

function HelpContent({ prototypes, selectedPrototypeIds, activeConversationId, setHelpOpen, showToast }: ReturnType<typeof useHelp>) {
  const [topic, setTopic] = useState(HELP_TOPICS[0]);
  const [filter, setFilter] = useState<CommandFilter>("all");
  const [query, setQuery] = useState("");
  const [preview, setPreview] = useState<GuideItem | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const [sending, setSending] = useState<ImpeccableCommand | null>(null);
  const [failed, setFailed] = useState<ImpeccableCommand | null>(null);

  useEffect(() => {
    if (document.activeElement?.matches("#rq-help-toggle:focus-visible")) search.current?.focus({ preventScroll: true });
  }, []);

  function close() {
    setHelpOpen(false);
    document.getElementById("rq-help-toggle")?.focus({ preventScroll: true });
  }

  function clearSearch() {
    setQuery("");
    search.current?.focus();
  }

  function chooseTopic(id: string) {
    setQuery("");
    setTopic(HELP_TOPICS.find(t => t.id === id) ?? HELP_TOPICS[0]);
  }

  const q = normalize(query);
  const terms = q.split(/\s+/);
  const matches = (text: string) => {
    const normalized = normalize(text);
    return terms.every(term => normalized.includes(term));
  };
  const sections = (q ? HELP_TOPICS : [topic]).map(group => ({
    ...group,
    items: q ? group.items.filter(item => matches([group.title, item.title, item.text, item.location, item.keywords].join(" "))) : group.items
  })).filter(group => group.items.length > 0);
  const commands = IMPECCABLE_COMMANDS.filter(cmd => q
    ? matches(["Impeccable", "/" + cmd.id, cmd.label, cmd.shortDesc].join(" "))
    : topic.id === "commands" && (filter === "all" || filter === cmd.category));
  const count = sections.reduce((n, section) => n + section.items.length, commands.length);

  const frames = prototypes.filter(p => activeConversationId && p.linkedConversationId === activeConversationId);
  const frame = (selectedPrototypeIds.length === 1 && frames.find(p => p.id === selectedPrototypeIds[0])) || frames[0];

  async function runCommand(command: ImpeccableCommand) {
    if (!frame || sending) return;
    setFailed(null);
    setSending(command);
    const response = await apiFetch("api/impeccable/run", {
      method: "POST",
      body: JSON.stringify({ command, prototypeId: frame.id, conversationId: frame.linkedConversationId })
    });
    setSending(null);
    if (!response.ok) {
      setFailed(command);
      return;
    }
    if (search.current?.isConnected) close();
    showToast("/" + command + " enviado a Codex", "success");
  }

  return (
    <div className="flex h-full w-full min-w-0 flex-col gap-3 md:flex-row md:gap-4"
      onKeyDown={event => {
        if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
        event.preventDefault();
        if (query) clearSearch();
        else close();
      }}>
      <div className="flex min-w-0 shrink-0 flex-col gap-3 md:w-[234px]">
        <div className="rq-field flex h-10 shrink-0 items-center gap-2.5 rounded-full bg-[var(--cs-surface)] pr-1.5 pl-4">
          <Search aria-hidden="true" size={16} className="shrink-0 text-[var(--cs-ink-2)]" />
          <input ref={search} type="text" value={query} onChange={event => setQuery(event.target.value)}
            aria-label="Buscar en la ayuda" placeholder="Buscar en la ayuda…" aria-controls="rq-help-content"
            className="min-w-0 flex-1 bg-transparent text-[13px] text-[var(--cs-ink)] placeholder-[var(--cs-ink-3)] outline-none" />
          {query && (
            <button type="button" aria-label="Borrar búsqueda" onClick={clearSearch}
              className="grid size-8 shrink-0 place-items-center rounded-full text-[var(--cs-ink-2)] hover:bg-[var(--cs-surface-highest)] hover:text-[var(--cs-ink)]">
              <X aria-hidden="true" size={15} />
            </button>
          )}
        </div>
        <nav aria-label="Temas de ayuda" className="hidden min-h-0 flex-col gap-1 overflow-y-auto p-1 md:flex">
          {HELP_TOPICS.map(({ id, title, subtitle, icon: Icon }) => {
            const active = !q && topic.id === id;
            return (
              <button key={id} type="button" aria-pressed={active} onClick={() => chooseTopic(id)}
                className={"os-squircle flex shrink-0 items-center gap-3 rounded-[20px] px-3 py-3 text-left transition-colors " + (active
                  ? "bg-[var(--cs-secondary-container)] text-[var(--cs-on-secondary)]"
                  : "bg-[var(--cs-surface)] text-[var(--cs-ink)] hover:bg-[var(--cs-surface-high)]")}>
                <span className={"grid size-8 shrink-0 place-items-center rounded-full " + (active
                  ? "bg-[var(--cs-primary)] text-[var(--cs-on-primary)]"
                  : "bg-[var(--cs-surface-high)] text-[var(--cs-primary)]")}>
                  <Icon aria-hidden="true" size={16} />
                </span>
                <span>
                  <span className="block text-[13px] font-semibold">{title}</span>
                  <span className={"mt-0.5 block text-[11px] leading-snug " + (active ? "text-[var(--cs-on-secondary)]" : "text-[var(--cs-ink-2)]")}>
                    {subtitle}
                  </span>
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 aria-live="polite" className={"pl-1 text-[18px] font-semibold leading-tight text-[var(--cs-ink)] " + (!q ? "sr-only md:not-sr-only" : "")}>
            {q ? count === 1 ? "1 resultado" : count + " resultados" : topic.title}
          </h2>
          {!q && (
            <div className="min-w-0 flex-1 md:hidden">
              <CaelestiaSelect ariaLabel="Tema de ayuda" options={TOPIC_OPTIONS} value={topic.id} onChange={chooseTopic} className={HELP_SELECT} />
            </div>
          )}
          <button type="button" aria-label="Cerrar ayuda" onClick={close}
            className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--cs-surface)] text-[var(--cs-ink-2)] hover:bg-[var(--cs-surface-high)] hover:text-[var(--cs-ink)]">
            <X aria-hidden="true" size={18} />
          </button>
        </div>

        {!q && topic.id === "commands" && (
          <CaelestiaSelect ariaLabel="Filtrar comandos" options={COMMAND_FILTERS} value={filter} onChange={setFilter} className={HELP_SELECT} />
        )}
        <div key={q || topic.id + filter} id="rq-help-content" role="region" aria-label="Contenido de ayuda" tabIndex={0}
          className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain pr-1 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--cs-primary)]">
          {sections.map(section => (
            <section key={section.id} aria-label={section.title}>
              {q && <h3 className="mb-2 px-1 text-[13px] font-semibold text-[var(--cs-primary)]">{section.title}</h3>}
              <GuideList items={section.items} onPreview={setPreview} />
            </section>
          ))}
          {commands.length > 0 && (
            <section aria-label="Comandos de Impeccable" className="space-y-2">
              {q && <h3 className="px-1 text-[13px] font-semibold text-[var(--cs-primary)]">Impeccable</h3>}
              <p className="px-1 pb-1 text-[13px] leading-relaxed text-[var(--cs-ink-2)]">
                {frame
                  ? "Estos comandos sirven para revisar o cambiar un diseño. Comprueba el nombre del frame antes de enviarlos a Codex."
                  : "Estos comandos sirven para revisar o cambiar un diseño. Crea un frame para poder usarlos."}
              </p>
              {commands.map(cmd => (
                <article key={cmd.id} className="os-squircle rounded-[20px] bg-[var(--cs-surface)] p-4">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                    <h3 className="text-[14px] font-semibold text-[var(--cs-ink)]">{cmd.label}</h3>
                    <code className="font-mono text-xs text-[var(--cs-primary)]">/{cmd.id}</code>
                  </div>
                  <p className="mt-1 text-[13px] leading-relaxed text-[var(--cs-ink-2)]">{cmd.shortDesc}</p>
                  {isReadOnlyImpeccableCommand(cmd.id) && (
                    <p className="mt-1 text-xs font-medium text-[var(--cs-primary)]">Solo revisa. Tu diseño se conserva.</p>
                  )}
                  {frame && (
                    <button type="button" aria-disabled={sending !== null} onClick={() => void runCommand(cmd.id)}
                      aria-describedby={failed === cmd.id ? "rq-help-command-error" : undefined}
                      aria-label={"Ejecutar en " + frame.title + ", " + cmd.label} title={frame.title}
                      className="mt-3 inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-full bg-[var(--cs-secondary-container)] px-3.5 py-1.5 text-[12px] font-medium text-[var(--cs-on-secondary)] hover:brightness-110 aria-disabled:cursor-wait">
                      <Play aria-hidden="true" className="size-3 shrink-0 fill-current" />
                      <span className="truncate">{sending === cmd.id ? "Enviando…" : "Ejecutar en " + frame.title}</span>
                    </button>
                  )}
                  {failed === cmd.id && (
                    <p id="rq-help-command-error" role="alert" className="mt-2 text-[13px] text-[var(--cs-coral)]">
                      No se pudo enviar el comando. Vuelve a intentarlo.
                    </p>
                  )}
                </article>
              ))}
            </section>
          )}
          {count === 0 && (
            <div className="os-squircle space-y-3 rounded-[22px] bg-[var(--cs-surface)] p-4">
              <p className="text-[13px] leading-relaxed text-[var(--cs-ink)]">No encontramos ese tema. Prueba con «comentarios», «móvil» o «ahorro».</p>
              <button type="button" onClick={clearSearch}
                className="rounded-full bg-[var(--cs-surface-highest)] px-4 py-2 text-[13px] font-medium text-[var(--cs-ink)] hover:brightness-110">
                Volver a la guía
              </button>
            </div>
          )}
        </div>
      </div>
      {preview && <GuidePreview item={preview} onClose={() => setPreview(null)} />}
    </div>
  );
}

export function RightHelpDrawer() {
  const drawerMotion = useSideDrawerMotion();
  const help = useHelp();
  return (
    <AnimatePresence>
      {help.helpOpen && (
        <motion.aside id="rq-help" aria-label="Ayuda de Riquex Canvas" key="right-help-drawer" {...drawerMotion}
          className="rq-side-drawer os-squircle pointer-events-auto absolute bottom-[48px] right-0 top-[48px] z-40 flex w-[min(860px,calc(100%-16px))] rounded-l-[38px] p-4 md:p-5">
          <DockSurface />
          <HelpContent {...help} />
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
