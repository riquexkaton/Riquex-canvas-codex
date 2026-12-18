import { useEffect } from "react";
import { create } from "zustand";
import type { PrototypeMeta, VisualReviewFinding } from "@riquex/shared";
import { useCanvasStore } from "../store/canvasStore";

export type NekoCue = {
  mood: "sent" | "alert" | "nod" | "review" | "error" | "twins";
  message: string;
  fix?: { id: string; title: string; viewport?: string; prompt: string };
};

const advice: Record<VisualReviewFinding["category"], [string, string]> = {
  integration: ["Falta verificar una función del frame.", "Comprueba las integraciones, fuentes e interacciones solicitadas y corrige el fallo."],
  contrast: ["Hay texto con poco contraste.", "Mejora el contraste del texto con su fondo sin cambiar la paleta."],
  overflow: ["El contenido se sale de la pantalla.", "Ajusta el contenido al área visible sin ocultar información."],
  clipping: ["Puede haber texto recortado.", "Revisa los textos y controles recortados y ajusta sus contenedores."],
  overlap: ["Dos elementos podrían estar superpuestos.", "Separa los elementos que se solapan sin alterar la jerarquía visual."],
  "broken-media": ["Un recurso visual no se muestra bien.", "Comprueba la carga y las proporciones de las imágenes e iconos."],
  "hidden-section": ["Una sección podría quedar oculta.", "Comprueba qué secciones quedan ocultas por error y recupera su contenido."],
  ultrawide: ["Revisa los espacios en pantallas anchas.", "Ajusta el ancho de lectura y el espacio entre secciones en pantallas grandes."],
  console: ["La consola registró un error.", "Reproduce y corrige el error de consola detectado en la revisión."],
  network: ["Un recurso no pudo cargarse.", "Comprueba qué recurso falló al cargar y corrige su referencia."]
};

function reviewResult(frame: PrototypeMeta): NekoCue {
  const { finding, incomplete, pass } = frame.review!;
  if (incomplete) return { mood: "error", message: "Quedaron comprobaciones pendientes. Revisa el frame otra vez." };
  if (finding && Object.hasOwn(advice, finding.category)) {
    const [summary, change] = advice[finding.category];
    const size = finding.viewport ? " a " + finding.viewport + " px" : "";
    return {
      mood: "alert",
      message: summary,
      fix: {
        id: frame.id, title: frame.title, viewport: finding.viewport,
        prompt: "Verifica el problema detectado" + size + " y, si se confirma, aplica este ajuste. " + change
      }
    };
  }
  return { mood: "sent", message: pass > 1 ? "Ajustes guardados. Terminó la revisión." : "¡Revisión terminada!" };
}

// One transient cue at a time. Never queue chatter behind a review.
const useCue = create<{ cue: NekoCue | null }>(() => ({ cue: null }));
export function dismissCue() {
  useCue.setState({ cue: null });
}
function react(cue: NekoCue) {
  if (useCanvasStore.getState().showNeko) useCue.setState({ cue });
}

export function onFrameDuplicated() {
  if (useCue.getState().cue?.fix) return;
  react({ mood: "twins", message: "¡Gemelos! Ya puedes probar otra idea en la copia." });
}

const tips = {
  pick: "Pulsa C para comentar un elemento sin ir a la barra.",
  "free-pin": "Pulsa N para dejar un pin en cualquier punto del lienzo.",
  move: "Con V vuelves a mover frames.",
  overview: "Pulsa el contador de frames para verlos todos y buscar por nombre.",
  arrange: "Haz clic derecho en el lienzo vacío y elige «Ordenar frames»."
};
type Tip = keyof typeof tips;
const uses = new Map<Tip, number>();
const known = new Set<Tip>();
let nextTip = 0;

export function resetNeko() {
  dismissCue();
  known.clear();
  uses.clear();
  nextTip = 0;
  try {
    for (const tool of Object.keys(tips)) localStorage.removeItem("rq_neko_known_" + tool);
  } catch { /* Session only. */ }
}

export function learnedTip(tool: Tip) {
  if (known.has(tool)) return;
  known.add(tool);
  try { localStorage.setItem("rq_neko_known_" + tool, "1"); } catch { /* Session only. */ }
}

export function suggestTip(tool: Tip) {
  const state = useCanvasStore.getState();
  if (known.has(tool) || !state.showNeko || state.nekoLevel === "silent" || state.launcherOpen || state.playingPrototypeId) return;
  const count = (uses.get(tool) ?? 0) + 1;
  uses.set(tool, count);
  if (count < 2 || Date.now() < nextTip || useCue.getState().cue) return;
  if (state.reviewingIds.length || state.prototypes.some(p => p.generationStatus === "generating")) return;
  try {
    if (localStorage.getItem("rq_neko_known_" + tool)) {
      known.add(tool);
      return;
    }
  } catch { /* Session only. */ }
  learnedTip(tool);
  nextTip = Date.now() + (state.nekoLevel === "expressive" ? 45000 : 120000);
  react({ mood: "alert", message: tips[tool] });
}

function reviewProgress(frame: PrototypeMeta): NekoCue {
  const review = frame.generationStatus === "generating" ? frame.review : undefined;
  let message = "Preparando la captura…";
  if (frame.generationLabel === "Corrigiendo…" || review?.phase === "adjustment") {
    message = "Comprobando los ajustes…";
  } else if (review?.incomplete) {
    message = "La captura quedó incompleta. La revisión sigue en curso.";
  } else if (review?.phase === "analysis") {
    message = review.pass > 1 ? "Revisando la versión corregida…" : "Analizando el diseño…";
  } else if (frame.generationStatus === "generating" && !review) {
    message = "Revisando el diseño…";
  }
  return { mood: "review", message };
}

export function useNekoFeedback(frames: PrototypeMeta[]) {
  const cue = useCue(s => s.cue);
  const reviewingIds = useCanvasStore(s => s.reviewingIds);
  const level = useCanvasStore(s => s.nekoLevel);
  const current = frames.find(p => reviewingIds.includes(p.id) || (p.generationStatus === "generating" &&
    (p.review || p.generationLabel === "Revisando…" || p.generationLabel === "Corrigiendo…")));

  useEffect(() => useCanvasStore.subscribe((s, prev) => {
    if (!s.showNeko || s.nekoLevel !== prev.nekoLevel || s.activeConversationId !== prev.activeConversationId) {
      if (useCue.getState().cue) dismissCue();
      return;
    }
    if (!prev.hydrated || s.prototypes === prev.prototypes) return;
    const old = new Map(prev.prototypes.map(p => [p.id, p]));
    const scoped = s.prototypes.filter(p => p.linkedConversationId === s.activeConversationId);
    const finished = scoped.find(p => p.review?.phase === "finished" &&
      (old.get(p.id)?.review?.phase !== "finished" || old.get(p.id)?.updatedAt !== p.updatedAt));
    if (finished) {
      react(reviewResult(finished));
      return;
    }
    const fix = useCue.getState().cue?.fix;
    const byId = new Map(scoped.map(p => [p.id, p]));
    if (fix) {
      if (byId.get(fix.id)?.review?.phase === "finished") return;
      dismissCue();
    }
    if (scoped.some(p => !old.has(p.id) && p.generationKind === "create" && !p.review)) {
      react({ mood: "alert", message: s.nekoLevel === "expressive" ? "Voy haciendo sitio para el nuevo frame." : "" });
    } else if (scoped.some(p => p.generationStatus === "ready" &&
      (!old.has(p.id) || old.get(p.id)?.generationKind === "create"))) {
      if (useCue.getState().cue?.mood !== "twins") react({ mood: "sent", message: "¡Nuevo frame listo! ¿Lo probamos?" });
    } else if (prev.prototypes.some(p => p.linkedConversationId === s.activeConversationId &&
      p.generationStatus === "ready" && !byId.has(p.id))) {
      react({ mood: "nod", message: "Un poco más de espacio en el lienzo." });
    }
  }), []);

  useEffect(() => {
    if (!cue || (cue.fix && level !== "silent")) return;
    const timer = window.setTimeout(dismissCue, cue.mood === "alert" ? 7500 : 3500);
    return () => window.clearTimeout(timer);
  }, [cue, level]);

  const active = current ? reviewProgress(current) : cue;
  if (!active) return null;
  const quiet = level === "silent" || (level === "balanced" && ["twins", "nod"].includes(active.mood));
  return quiet ? { mood: active.mood, message: "" } : active;
}
