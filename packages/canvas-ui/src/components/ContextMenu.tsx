import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useReactFlow } from "@xyflow/react";
import {
  BookmarkPlus,
  ChevronDown,
  Code2,
  Compass,
  Copy,
  Crosshair,
  Download,
  Focus,
  Maximize,
  Maximize2,
  Monitor,
  Pencil,
  Pin,
  Play,
  Plus,
  RefreshCw,
  ScanEye,
  ScanSearch,
  ShieldCheck,
  Smartphone,
  Tablet,
  Trash2
} from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import {
  VIEWPORT_DIMENSIONS,
  type ImpeccableCommand,
  type PrototypeMeta,
  type ViewportPreset
} from "@riquex/shared";
import { useCanvasStore } from "../store/canvasStore";
import { apiFetch } from "../lib/api";
import { downloadPrototypeHtml } from "../lib/exportHtml";
import { M3_SPRING_FAST } from "../lib/motion";

interface ContextMenuProps {
  onNewPrototypeAt: (pos: { x: number; y: number }) => void;
}

const ITEM_CLASS = "rq-menu-item";

function MenuGroup({ icon: Icon, label, hint, children, expanded, toggle }: {
  expanded: string | null;
  toggle: (label: string | null) => void;
  icon: typeof Monitor;
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  const id = useId();
  const open = expanded === label;
  return (
    <div className="rq-menu-group" data-open={open}>
      <button type="button" className={ITEM_CLASS} aria-expanded={open} aria-controls={id}
        onClick={() => toggle(open ? null : label)}>
        <Icon />
        {label}
        <span className="ml-auto text-xs tabular-nums opacity-80">{hint}</span>
        <ChevronDown className="rq-menu-chevron" />
      </button>
      <div id={id} className="rq-menu-options" inert={!open}>
        <div>{children}</div>
      </div>
    </div>
  );
}

export function ContextMenu({ onNewPrototypeAt }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const [expanded, toggle] = useState<string | null>(null);
  const groups = { expanded, toggle };
  const { fitView } = useReactFlow();

  const {
    contextMenu,
    prototypes,
    activeConversationId,
    pinnedReferenceIds,
    prototypeReferenceMap,
    setContextMenu,
    setSelectedPrototypeIds,
    setMode,
    setDraftComment,
    setPlayingPrototypeId,
    upsertPrototype,
    removePrototype,
    bumpReload,
    requestFocusPrototype,
    showToast
  } = useCanvasStore(
    useShallow((s) => ({
      contextMenu: s.contextMenu,
      prototypes: s.prototypes,
      activeConversationId: s.activeConversationId,
      pinnedReferenceIds: s.pinnedReferenceIds,
      prototypeReferenceMap: s.prototypeReferenceMap,
      setContextMenu: s.setContextMenu,
      setSelectedPrototypeIds: s.setSelectedPrototypeIds,
      setMode: s.setMode,
      setDraftComment: s.setDraftComment,
      setPlayingPrototypeId: s.setPlayingPrototypeId,
      upsertPrototype: s.upsertPrototype,
      removePrototype: s.removePrototype,
      bumpReload: s.bumpReload,
      requestFocusPrototype: s.requestFocusPrototype,
      showToast: s.showToast
    }))
  );

  useEffect(() => {
    if (!contextMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current?.contains(e.target as Node)) return;
      setContextMenu(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setContextMenu(null);
    };
    window.addEventListener("mousedown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [contextMenu, setContextMenu]);

  const isAnyGenerating = prototypes.some((p) => p.generationStatus === "generating");
  useLayoutEffect(() => {
    toggle(null);
    const menu = menuRef.current;
    if (!menu || !contextMenu) return;
    // Reserve the largest group so opening it never moves the trigger.
    const position = () => {
      const options = Array.from(menu.querySelectorAll<HTMLElement>(".rq-menu-options"));
      const extra = Math.max(0, ...options.map(el => el.firstElementChild?.scrollHeight ?? 0));
      const height = menu.scrollHeight + 2 - options.reduce((sum, el) => sum + el.offsetHeight, 0) + extra;
      const x = Math.min(contextMenu.screenX, window.innerWidth - menu.offsetWidth - 10);
      const y = Math.min(contextMenu.screenY, window.innerHeight - height - 10);
      menu.style.left = Math.max(10, x) + "px";
      menu.style.top = Math.max(10, y) + "px";
    };
    position();
    window.addEventListener("resize", position);
    return () => {
      window.removeEventListener("resize", position);
    };
  }, [contextMenu, isAnyGenerating]);

  if (!contextMenu || isAnyGenerating) return <AnimatePresence />;

  const close = () => setContextMenu(null);

  if (contextMenu.kind === "pane") {
    return (
      <AnimatePresence>
        <motion.div
          key="pane-menu"
          ref={menuRef}
          initial={reduced ? false : { opacity: 0, scale: 0.92, y: -6 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.94, y: -4 }}
          transition={M3_SPRING_FAST}
          style={{ transformOrigin: "top left" }}
          className="rq-context-menu fixed z-50"
        >
          <div className="rq-menu-content">
            <button
              type="button"
              onClick={() => {
                close();
                setDraftComment({
                  anchorType: "canvas",
                  prototypeId: null,
                  x: Math.round(contextMenu.flowX),
                  y: Math.round(contextMenu.flowY),
                  screenX: contextMenu.screenX,
                  screenY: contextMenu.screenY
                });
              }}
              className={ITEM_CLASS}
            >
              <Pin />
              <span>Dejar nota aquí</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const pos = { x: Math.round(contextMenu.flowX), y: Math.round(contextMenu.flowY) };
                close();
                onNewPrototypeAt(pos);
              }}
              className={ITEM_CLASS}
            >
              <Plus />
              <span>Nuevo frame aquí</span>
            </button>

            <button
              type="button"
              onClick={() => {
                close();
                void fitView({ padding: { top: "110px", bottom: "108px", left: "84px", right: "50px" }, duration: 320 });
              }}
              className={ITEM_CLASS}
            >
              <Maximize2 />
              <span>Centrar vista</span>
            </button>
          </div>
        </motion.div>
      </AnimatePresence>
    );
  }

  const proto = prototypes.find((p) => p.id === contextMenu.prototypeId);
  if (!proto) return null;

  const patchProto = async (patch: Partial<PrototypeMeta>) => {
    const res = await apiFetch(`api/prototypes/${proto.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch)
    });
    if (res.ok) upsertPrototype((await res.json()) as PrototypeMeta);
  };

  const setViewport = (vp: Exclude<ViewportPreset, "custom">) => {
    close();
    const dims = VIEWPORT_DIMENSIONS[vp];
    void patchProto({ viewport: vp, width: dims.width, height: dims.height });
  };

  const copyHtml = async () => {
    close();
    const res = await apiFetch(`api/prototypes/${proto.id}/html`);
    if (res.ok) {
      await navigator.clipboard.writeText(await res.text());
      showToast(`HTML de "${proto.title}" copiado`, "success");
    }
  };

  const downloadHtml = async () => {
    close();
    await downloadPrototypeHtml(proto, showToast);
  };

  const duplicate = async () => {
    close();
    const res = await apiFetch(`api/prototypes/${proto.id}/duplicate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({})
    });
    if (res.ok) {
      const created = (await res.json()) as PrototypeMeta;
      upsertPrototype(created);
      requestFocusPrototype(created.id);
      showToast(`Duplicado como "${created.title}"`, "success");
    }
  };

  const rename = () => {
    close();
    useCanvasStore.getState().setDialog({
      kind: "prompt",
      title: "Renombrar frame",
      defaultValue: proto.title,
      confirmLabel: "Guardar",
      onSubmit: (next) => {
        if (next.trim()) void patchProto({ title: next.trim() });
      }
    });
  };

  const saveToLibrary = async () => {
    close();
    showToast(`Capturando "${proto.title}" para tu Biblioteca…`, "info");
    try {
      const res = await apiFetch(`api/references/from-prototype/${encodeURIComponent(proto.id)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: proto.title })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.ok) {
        showToast(`"${proto.title}" guardado en tu Biblioteca`, "success");
      } else {
        showToast(data?.error || "No se pudo guardar en la Biblioteca.", "error");
      }
    } catch {
      showToast("Error al guardar frame en la Biblioteca.", "error");
    }
  };

  const linkedReferenceId = prototypeReferenceMap[proto.id] ?? pinnedReferenceIds[0] ?? null;

  const runVisualReview = async (mode: "fix" | "report") => {
    const { reviewingIds, setReviewing } = useCanvasStore.getState();
    if (reviewingIds.includes(proto.id)) {
      close();
      showToast("Este frame ya se está revisando.", "info");
      return;
    }
    const convId = proto.linkedConversationId ?? activeConversationId;
    if (!convId) {
      close();
      showToast("Vincula primero este frame al chat para revisar la página.", "warn");
      return;
    }
    setReviewing(proto.id, true);
    close();
    showToast(
      mode === "fix"
        ? `Auditando "${proto.title}" para revisión y corrección visual…`
        : `Auditando "${proto.title}" (solo diagnóstico visual)…`,
      "info"
    );
    try {
      const res = await apiFetch(`api/prototypes/${encodeURIComponent(proto.id)}/visual-review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: convId, mode })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.dispatched) {
        if (data.prototype && useCanvasStore.getState().reviewingIds.includes(proto.id)) upsertPrototype(data.prototype);
        const domCount = Number(data.findingsCount ?? 0);
        const shots = Number(data.screenshotsCount ?? 1);
        showToast(
          `Revisión visual enviada (${domCount} alerta${domCount === 1 ? "" : "s"} DOM · ${shots} captura${shots === 1 ? "" : "s"})`,
          "success"
        );
      } else if (data?.cancelled) {
        showToast("Revisión cancelada", "info");
      } else {
        showToast(data?.reason || "No se pudo iniciar la revisión visual.", "warn");
      }
    } catch {
      showToast("Error de red al iniciar la revisión visual.", "error");
    } finally {
      setReviewing(proto.id, false);
    }
  };

  const verifyFidelity = async () => {
    if (!linkedReferenceId) {
      close();
      showToast("Fija primero una referencia en la Biblioteca para comparar fidelidad.", "warn");
      return;
    }
    close();
    showToast("Capturando frame y comparando 1-a-1 contra la referencia…", "info");
    try {
      const res = await apiFetch(`api/prototypes/${encodeURIComponent(proto.id)}/verify-fidelity`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          referenceId: linkedReferenceId,
          conversationId: proto.linkedConversationId ?? activeConversationId
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.dispatched) {
        showToast("Comparativa visual enviada a Codex para ajuste fino", "success");
      } else {
        showToast(data?.reason || "No se pudo iniciar la verificación de fidelidad.", "warn");
      }
    } catch {
      showToast("Error de red al verificar fidelidad.", "error");
    }
  };

  const runImpeccable = async (command: ImpeccableCommand, label: string) => {
    const convId = proto.linkedConversationId ?? activeConversationId;
    if (!convId) {
      close();
      showToast("Vincula primero este frame al chat para ejecutar Impeccable.", "warn");
      return;
    }
    close();
    showToast(`Impeccable: ${label} enviado a Codex`, "success");
    try {
      const res = await apiFetch("api/impeccable/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          command,
          prototypeId: proto.id,
          conversationId: convId
        })
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        showToast(data?.reason || "No se pudo ejecutar Impeccable.", "warn");
      }
    } catch {
      showToast("Error de red al ejecutar Impeccable.", "error");
    }
  };

  const remove = () => {
    close();
    useCanvasStore.getState().setDialog({
      kind: "confirm",
      title: "Eliminar frame",
      message: `¿Seguro que quieres eliminar "${proto.title}"?`,
      confirmLabel: "Eliminar",
      danger: true,
      onConfirm: async () => {
        const res = await apiFetch(`api/prototypes/${proto.id}`, { method: "DELETE" });
        if (res.ok) {
          removePrototype(proto.id);
          showToast(`"${proto.title}" eliminado`, "info");
        }
      }
    });
  };

  return (
    <AnimatePresence>
      <motion.div
        key={`node-menu-${proto.id}`}
        ref={menuRef}
        initial={reduced ? false : { opacity: 0, scale: 0.92, y: -6 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94, y: -4 }}
        transition={M3_SPRING_FAST}
        style={{ transformOrigin: "top left" }}
        className="rq-context-menu fixed z-50"
      >
        <div className="rq-menu-content">
          {proto.interactive !== false && (
            <button
              type="button"
              onClick={() => {
                close();
                setPlayingPrototypeId(proto.id);
              }}
              className={ITEM_CLASS}
            >
              <Play />
              <span>Probar a pantalla completa</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              close();
              setMode("pick");
            }}
            className={ITEM_CLASS}
          >
            <Crosshair />
            <span>Comentar elemento</span>
          </button>

          <button type="button" onClick={() => void saveToLibrary()} className={ITEM_CLASS}>
            <BookmarkPlus />
            <span>Guardar en Biblioteca</span>
          </button>

          <hr />
          <MenuGroup {...groups} icon={Monitor} label="Resolución" hint={`${proto.width}×${proto.height}`}>
            {([
              ["desktop", "Escritorio", Monitor],
              ["tablet", "Tablet", Tablet],
              ["mobile", "Móvil", Smartphone]
            ] as const).map(([id, label, Icon]) => (
              <button key={id} type="button" className={ITEM_CLASS} aria-pressed={proto.viewport === id}
                onClick={() => setViewport(id)}>
                <Icon />{label}
                <span className="ml-auto text-xs tabular-nums">{VIEWPORT_DIMENSIONS[id].width} px</span>
              </button>
            ))}
          </MenuGroup>
          <MenuGroup {...groups} icon={Compass} label="Impeccable">
            {([
              ["audit", "Auditar", ShieldCheck],
              ["critique", "Criticar", Compass],
              ["fix-slop", "AI Slop", ScanSearch]
            ] as const).map(([id, label, Icon]) => (
              <button key={id} type="button" className={ITEM_CLASS} onClick={() => void runImpeccable(id, label)}>
                <Icon />{label}
              </button>
            ))}
          </MenuGroup>
          <MenuGroup {...groups} icon={ScanEye} label="Revisar" hint="Móvil → 4K">
            <button type="button" onClick={() => void runVisualReview("fix")} className={ITEM_CLASS}>
              <ScanEye />
              <span>Revisar y corregir</span>
            </button>

            <button type="button" onClick={() => void runVisualReview("report")} className={ITEM_CLASS}>
              <ScanSearch />
              <span>Solo diagnosticar</span>
            </button>

            {linkedReferenceId && (
              <button type="button" onClick={() => void verifyFidelity()} className={ITEM_CLASS}>
                <ScanEye />
                <span>Ajustar fidelidad (1-a-1)</span>
              </button>
            )}

          </MenuGroup>
          <hr />
          <button type="button" onClick={rename} className={ITEM_CLASS}>
            <Pencil />
            <span>Renombrar</span>
          </button>

          <button type="button" onClick={() => void duplicate()} className={ITEM_CLASS}>
            <Copy />
            <span>Duplicar</span>
          </button>

          <MenuGroup {...groups} icon={Code2} label="Exportar HTML">
            <button type="button" onClick={() => void copyHtml()} className={ITEM_CLASS}>
              <Code2 />
              <span>Copiar HTML</span>
            </button>

            <button type="button" onClick={() => void downloadHtml()} className={ITEM_CLASS}>
              <Download />
              <span>Descargar .html</span>
            </button>

          </MenuGroup>
          <MenuGroup {...groups} icon={Focus} label="Vista del frame">
            <button
              type="button"
              onClick={() => {
                close();
                bumpReload(proto.id);
              }}
              className={ITEM_CLASS}
            >
              <RefreshCw />
              <span>Recargar vista</span>
            </button>

            <button
              type="button"
              onClick={() => {
                close();
                setSelectedPrototypeIds([proto.id]);
                void fitView({
                  nodes: [{ id: proto.id }],
                  padding: 0.02,
                  maxZoom: 2.5,
                  duration: 380
                });
              }}
              className={ITEM_CLASS}
            >
              <Maximize />
              <span>Hacer énfasis</span>
            </button>

            <button
              type="button"
              onClick={() => {
                close();
                setSelectedPrototypeIds([proto.id]);
                requestFocusPrototype(proto.id);
              }}
              className={ITEM_CLASS}
            >
              <Focus />
              <span>Enfocar frame</span>
            </button>

          </MenuGroup>
          <hr />

          <button
            type="button"
            onClick={remove}
            className={`${ITEM_CLASS} text-[var(--cs-coral)]`}
          >
            <Trash2 />
            <span>Eliminar</span>
          </button>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}

