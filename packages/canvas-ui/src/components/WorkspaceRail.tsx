import { learnedTip, suggestTip } from "../hooks/useNekoFeedback";
import { DockSurface } from "./CanvasBackground";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePreview } from "../lib/api";
import { useReactFlow } from "@xyflow/react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChevronLeft, ChevronRight, AppWindow, LayoutGrid, Search, X } from "lucide-react";
import type { PrototypeMeta } from "@riquex/shared";
import { M3_SPRING_FAST, M3_SPRING_SPATIAL } from "../lib/motion";
import { useCanvasStore } from "../store/canvasStore";

type Frame = PrototypeMeta;
const number = (index: number) => String(index + 1).padStart(2, "0");
const pending = new Set<() => void>();
let running = 0;
function pump() {
  while (running < 2 && pending.size) {
    const next = pending.values().next().value!;
    pending.delete(next);
    next();
  }
}

const shots = new Map<string, string>();

function PreviewFallback({ frame }: { frame: Frame }) {
  const token = useCanvasStore(s => s.reloadTokens[frame.id] ?? 0);
  const html = usePreview(frame.id, token, true, true);
  const wrapper = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useEffect(() => {
    const observer = new ResizeObserver(([{ contentRect }]) => {
      setScale(Math.min(contentRect.width / frame.width, contentRect.height / frame.height));
    });
    observer.observe(wrapper.current!);
    return () => observer.disconnect();
  }, [frame.width, frame.height]);
  return <div ref={wrapper} className="pointer-events-none absolute inset-0 overflow-hidden">
    {html && scale > 0 && <iframe srcDoc={html} sandbox="allow-scripts" tabIndex={-1}
      title={frame.title} aria-hidden="true" className="absolute left-1/2 top-1/2 border-0 bg-white"
      style={{ width: frame.width, height: frame.height, maxWidth: "none", maxHeight: "none",
        transform: "translate(-50%, -50%) scale(" + scale + ")" }} />}
  </div>;
}

function Thumbnail({ frame }: { frame: Frame }) {
  const token = useCanvasStore(s => s.reloadTokens[frame.id] ?? 0);
  const key = JSON.stringify([frame.id, frame.updatedAt, token, frame.width, frame.height]);
  const [src, setSrc] = useState(() => shots.get(key));
  const [fallback, setFallback] = useState(false);
  useEffect(() => {
    const cached = shots.get(key);
    setSrc(cached);
    setFallback(false);
    if (cached || frame.generationStatus !== "ready") return;
    // Only the visible cards and the rail popover mount thumbnails.
    let alive = true;
    const timer = window.setTimeout(() => setFallback(true), 400);
    const load = () => {
      running++;
      window.riquex.request("api/prototypes/" + frame.id + "/thumbnail", "GET", {})
        .then(({ raw }) => {
          if (typeof raw !== "string" || !raw.startsWith("data:image/")) {
            if (alive) setFallback(true);
            return;
          }
          shots.set(key, raw);
          if (shots.size > 40) shots.delete(shots.keys().next().value!);
          if (alive) setSrc(raw);
        })
        .catch(() => { if (alive) setFallback(true); })
        .finally(() => { clearTimeout(timer); running--; pump(); });
    };
    pending.add(load);
    pump();
    return () => { alive = false; clearTimeout(timer); pending.delete(load); };
  }, [key, frame.id, frame.generationStatus]);
  return <div className="relative grid aspect-[16/10] w-full place-items-center overflow-hidden os-squircle rounded-xl bg-[var(--cs-canvas)] text-[var(--cs-ink-2)]">
    {src ? <img src={src} alt="" className="absolute inset-0 h-full w-full object-contain"
      onError={() => { shots.delete(key); setSrc(undefined); setFallback(true); }} />
      : fallback ? <PreviewFallback frame={frame} /> : <AppWindow size={18} />}
  </div>;
}

function matchingFrames(frames: Frame[], query: string) {
  const normalize = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
  return frames.map((frame, i) => ({ frame, i }))
    .filter(({ frame, i }) => normalize(number(i) + " " + frame.title).includes(normalize(query)));
}

function FrameTray({ frames, active, choose, close }: {
  frames: Frame[]; active: string; choose: (id: string) => void; close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const lastWheel = useRef(-Infinity);
  const reduced = useReducedMotion();
  const toggle = useRef<HTMLButtonElement>(null);
  const [searching, setSearching] = useState(false);
  const collapse = () => {
    setSearching(false);
    setQuery("");
    setCursor(active);
    toggle.current?.focus();
  };
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(active);
  const [visible, setVisible] = useState(5);
  const input = useRef<HTMLInputElement>(null);
  const focusFrame = useRef(false);
  const direction = useRef(0);
  const results = matchingFrames(frames, query);
  const total = results.length;
  const index = Math.max(0, results.findIndex(({ frame }) => frame.id === cursor));
  const start = Math.max(0, Math.min(total - visible, index - Math.floor(visible / 2)));
  const step = (n: number) => {
    const target = results[index + n];
    if (!target) return;
    direction.current = n;
    focusFrame.current = document.activeElement !== input.current;
    setCursor(target.frame.id);
  };
  useLayoutEffect(() => {
    if (!focusFrame.current) return;
    focusFrame.current = false;
    dialog.current?.querySelector<HTMLButtonElement>('[aria-current="true"]')?.focus({ preventScroll: true });
  }, [cursor]);
  useLayoutEffect(() => {
    const el = dialog.current!;
    const resize = () => setVisible(el.clientWidth >= 860 ? 5 : el.clientWidth >= 510 ? 3 : 1);
    const observer = new ResizeObserver(resize);
    el.showModal();
    toggle.current?.focus();
    resize();
    observer.observe(el);
    return () => { observer.disconnect(); el.close(); };
  }, []);
  return createPortal(
    <dialog ref={dialog} aria-label="Vista general de frames" onCancel={e => { e.preventDefault(); close(); }}
      onClick={e => { if (e.target === dialog.current) close(); }}
      onKeyDown={e => {
        e.stopPropagation();
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Escape") { e.preventDefault(); searching ? collapse() : close(); }
        if (e.key === "Enter" && total && e.target instanceof HTMLInputElement) choose(results[index].frame.id);
        const horizontal = e.key === "ArrowLeft" || e.key === "ArrowRight";
        const vertical = e.key === "ArrowUp" || e.key === "ArrowDown";
        if (horizontal || vertical) {
          if (horizontal && e.target === input.current && query) return;
          e.preventDefault();
          step(e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 1);
        }
      }}
      onWheel={e => {
        e.stopPropagation();
        const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        if (Math.abs(delta) < 3 || e.timeStamp - lastWheel.current < 150) return;
        lastWheel.current = e.timeStamp;
        step(Math.sign(delta));
      }}
      className="fixed left-[56px] right-3 bottom-[12px] top-auto mx-auto my-0 w-[min(calc(100vw-116px),1080px,145vh)] overflow-visible border-0 bg-transparent p-0 text-[var(--cs-ink)] backdrop:bg-transparent">
      <motion.div
        initial={reduced ? false : { scaleX: 0.22, scaleY: 0.15, "--rq-radius": "90px" }}
        animate={{ scaleX: 1, scaleY: 1, "--rq-radius": "26px" }}
        exit={reduced ? { opacity: 0, transition: { duration: 0 } } : {
          scaleX: 0.22, scaleY: 0, "--rq-radius": "90px",
          transition: { duration: 0.23, ease: [0.4, 0, 0.8, 0.3] }
        }}
        transition={M3_SPRING_SPATIAL}
        className="os-squircle relative origin-bottom rq-dock rq-dock-bottom rq-tray pb-1 [[data-rq-floating]_&]:pb-[64px]">
        <DockSurface />
        <motion.div initial={reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: reduced ? 0 : 0.1 } }}
          transition={{ duration: 0.14, delay: 0.09 }}>
        <div className="flex items-center justify-center gap-1 px-1 pt-6 pb-4">
          <button aria-label="Frame anterior" disabled={!index} onClick={() => step(-1)}
            className="grid size-9 shrink-0 place-items-center rounded-full hover:bg-[var(--cs-surface-highest)] disabled:opacity-25"><ChevronLeft size={18} strokeWidth={3}/></button>
          <div className="flex min-w-0 flex-1 items-center justify-center gap-3">
            {results.slice(start, start + visible).map(({frame, i}, slot) => {
              const current = start + slot === index;
              const moving = !reduced && direction.current !== 0;
              const bend = direction.current > 0 ? "24px 9px 9px 24px" : "9px 24px 24px 9px";
              return <motion.button key={frame.id} layout={reduced ? false : "position"}
                aria-current={current} aria-label={number(i) + " " + frame.title} title={frame.title}
                tabIndex={current ? 0 : -1}
                onClick={() => choose(frame.id)}
                className="group relative min-w-0 max-w-[230px] os-squircle rounded-xl focus-visible:outline-none"
                style={{ width: `calc((100% - ${(visible - 1) * 12}px) / ${visible})` }}
                transition={M3_SPRING_FAST}>
                <motion.div initial={false}
                  animate={{scale: current ? 1.04 : 1, y: current ? -4 : 0}}
                  transition={reduced ? { duration: 0 } : M3_SPRING_SPATIAL}
                  className={"relative os-squircle rounded-[14px] p-0.5 " + (current ? "" : "bg-[var(--cs-surface)] group-hover:bg-[var(--cs-surface-highest)]")}>
                  {current && <motion.div aria-hidden="true"
                    layoutId={reduced ? undefined : "frame-tray-selection"}
                    transition={M3_SPRING_SPATIAL}
                    className="pointer-events-none absolute inset-0">
                    <motion.div initial={moving ? { borderRadius: bend } : false}
                      animate={moving ? {
                        borderRadius: [bend, "26px 26px 26px 26px", "14px 14px 14px 14px"],
                        scaleX: [1, 1.055, 1], scaleY: [1, .9, 1]
                      } : {}}
                      transition={{ duration: .36, ease: "easeOut" }}
                      className="absolute inset-0 os-squircle rounded-[14px] border-2 border-[var(--cs-primary)] opacity-75" />
                  </motion.div>}
                  <Thumbnail frame={frame} />
                </motion.div>
                <span className={"mt-2 block truncate px-1 text-center text-[12px] font-medium " + (current ? "text-[var(--cs-primary)]" : "")}>{frame.title}</span>
              </motion.button>;
            })}
            {!total && <p className="py-8 text-xs">Sin resultados</p>}
          </div>
          <button aria-label="Frame siguiente" disabled={index >= total-1} onClick={() => step(1)}
            className="grid size-9 shrink-0 place-items-center rounded-full hover:bg-[var(--cs-surface-highest)] disabled:opacity-25"><ChevronRight size={18} strokeWidth={3}/></button>
        </div>
        <div className="relative mx-2 mb-2 flex items-center justify-center">
          <span aria-live="polite" className="absolute left-1 text-[12px] tabular-nums text-[var(--cs-ink-2)]">{total ? index + 1 : 0} / {total}</span>
          <motion.div role="search" initial={false} animate={{ width: searching ? 318 : 46 }}
            transition={reduced ? { duration: 0 } : { duration: searching ? .3 : .21, ease: [.32,.12,.2,1] }}
            className={"rq-field relative flex h-[46px] max-w-[calc(100%-88px)] items-center overflow-hidden rounded-full transition-colors motion-reduce:transition-none " +
              (searching ? "bg-[var(--cs-surface-highest)]" : "bg-[var(--cs-surface-high)] hover:bg-[var(--cs-surface-highest)]")}>
            <button ref={toggle} aria-expanded={searching} aria-label={searching ? "Contraer búsqueda" : "Buscar frame"}
              onClick={() => searching ? collapse() : setSearching(true)}
              className="grid size-[46px] shrink-0 place-items-center rounded-full text-[var(--cs-primary)]">
              <Search size={21} strokeWidth={2.25} aria-hidden="true" />
            </button>
            {searching && <motion.div initial={reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }}
              transition={{ duration: .13, delay: .07 }} className="flex min-w-0 flex-1 items-center">
              <input ref={input} autoFocus aria-label="Buscar frame" placeholder="Buscar frame" value={query}
                className="min-w-0 flex-1 bg-transparent font-sans text-[14px] font-normal tracking-normal placeholder:font-sans placeholder:text-[var(--cs-ink-2)] outline-none"
                onChange={e => { setQuery(e.target.value); setCursor(e.target.value ? "" : active); }} />
              {query && <button aria-label="Borrar búsqueda" title="Borrar búsqueda"
                onClick={() => { setQuery(""); setCursor(active); input.current?.focus(); }}
                className="mr-1 grid size-9 shrink-0 place-items-center rounded-full hover:bg-[var(--cs-surface)]">
                <X size={16} strokeWidth={2.5}/>
              </button>}
            </motion.div>}
          </motion.div>
          <button aria-label="Cerrar vista general" onClick={close} className="absolute right-0 grid size-9 place-items-center rounded-full hover:bg-[var(--cs-surface-highest)]"><X size={16}/></button>
        </div>
        </motion.div>
      </motion.div>
    </dialog>, document.body);
}

export function WorkspaceRail({ frames }: { frames: Frame[] }) {
  const { getNode, setViewport } = useReactFlow();
  const selected = useCanvasStore(s => s.selectedPrototypeIds.length === 1 ? s.selectedPrototypeIds[0] : null);
  const playing = useCanvasStore(s => s.playingPrototypeId);
  const focus = useCanvasStore(s => s.focusRequestId);
  const [last, setLast] = useState<string | null>(null);
  const [peek, setPeek] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const reduced = useReducedMotion();
  const nav = useRef<HTMLElement>(null);
  const wheelState = useRef({delta:0,time:0,lastStep:-Infinity});
  const timer = useRef<number | undefined>(undefined);
  const [height, setHeight] = useState(274);
  const index = Math.max(0, frames.findIndex(f => f.id === (playing || selected || last)));
  const active = frames[index];
  const count = Math.min(frames.length, height >= 220 ? 7 : height >= 164 ? 5 : height >= 106 ? 3 : 0);
  const start = Math.max(0, Math.min(frames.length - count, index - Math.floor(count / 2)));
  const row = Math.max(22, Math.min(34, Math.floor((height - 40) / (count || 1))));
  const preview = frames.find(f => f.id === peek);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setHeight(entry.contentRect.height));
    observer.observe(nav.current!);
    return () => { observer.disconnect(); clearTimeout(timer.current); };
  }, []);
  useEffect(() => { if (focus || selected) setLast(focus || selected); }, [focus, selected]);
  function hide() { clearTimeout(timer.current); setPeek(null); }
  function choose(id: string) {
    hide(); setOpen(false); setLast(id);
    const state = useCanvasStore.getState();
    state.setSelectedPrototypeIds([id]);
    const target = frames.find(f => f.id === id);
    if (state.playingPrototypeId && target?.generationStatus === "ready") {
      if (state.playingPrototypeId !== id) {
        state.setPlayingPrototypeId(id);
        if (state.mode === "format" || state.mode === "pick") state.setMode(state.mode);
      }
      return;
    }
    if (state.playingPrototypeId) state.setPlayingPrototypeId(null);
    const node = getNode(id);
    const { width, height } = document.querySelector(".react-flow")?.getBoundingClientRect() ?? {};
    if (!node || !width || !height || !target) {
      state.requestFocusPrototype(id);
      return;
    }
    state.requestFocusPrototype(null);
    const w = node.measured?.width || target.width + 16;
    const h = node.measured?.height || target.height + 46;
    // Leave room for the top notch and the chat launcher.
    const zoom = Math.max(.15, Math.min(2.5, width * .85 / w, (height - 56 - (state.showNeko ? 116 : 60)) / h));
    const centerY = Math.max(height * .405, 56 + h * zoom / 2);
    void setViewport({
      x: width / 2 - (node.position.x + w / 2) * zoom,
      y: centerY - (node.position.y + h / 2) * zoom,
      zoom
    }, { duration: reduced ? 0 : 420 });
  }
  useEffect(() => {
    const el = nav.current!;
    const tracker = wheelState.current;
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || !e.deltaY) return;
      e.preventDefault(); e.stopPropagation();
      if (e.timeStamp - tracker.time > 160 || Math.sign(tracker.delta) !== Math.sign(e.deltaY)) tracker.delta = 0;
      tracker.time = e.timeStamp;
      tracker.delta += e.deltaY * (e.deltaMode ? 32 : 1);
      if (Math.abs(tracker.delta) < 25 || tracker.time - tracker.lastStep < 115) return;
      const target = frames[index + Math.sign(tracker.delta)];
      tracker.delta = 0; tracker.lastStep = tracker.time;
      if (target) choose(target.id);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [frames, index]);

  return <nav aria-label="Navegación entre frames" ref={nav}
    className="relative flex min-h-0 w-11 flex-1 flex-col justify-center"
    onKeyDown={e => {
      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
      e.preventDefault(); e.stopPropagation();
      const target = frames[index + (e.key === "ArrowUp" ? -1 : 1)];
      if (target) { choose(target.id); requestAnimationFrame(() => nav.current?.querySelector<HTMLButtonElement>('[aria-current="true"]')?.focus()); }
    }}>
    <div className="os-squircle rounded-[24px] bg-[var(--rq-rail-group)] p-1">
      <div className="relative" style={{ height: count * row }}>
        {frames.slice(start, start + count).map((frame, slot) => {
          const current = frame.id === active.id;
          const size = current ? Math.min(26, row - 6) : frames.length > count ? 6 + 2 * Math.min(slot, count - slot - 1) : 9;
          return <motion.button key={frame.id} initial={false} animate={{ y: row * slot }}
            transition={reduced ? { duration: 0 } : M3_SPRING_SPATIAL}
            className="absolute inset-x-0 top-0 grid w-full place-items-center rounded-full hover:bg-[var(--cs-surface-highest)]"
            style={{ height: row }} aria-label={number(start + slot) + " " + frame.title} aria-current={current}
            onPointerEnter={() => { hide(); timer.current = window.setTimeout(() => setPeek(frame.id), 220); }}
            onPointerLeave={hide} onFocus={e => { if (e.target.matches(":focus-visible")) setPeek(frame.id); }}
            onBlur={hide} onClick={() => { if (!current) suggestTip("overview"); choose(frame.id); }}>
            <motion.span initial={false} animate={{ width: size, height: size, rotate: current ? 45 : 0, borderRadius: current ? 9 : 20 }}
              transition={reduced ? { duration: 0 } : M3_SPRING_FAST}
              className={"grid place-items-center " + (current ? "rq-active-marker bg-[var(--cs-primary)]" : "bg-[var(--cs-ink-2)]")}>
              {current && <span className="size-2 rounded-full bg-[var(--cs-on-primary)]" />}
            </motion.span>
          </motion.button>;
        })}
      </div>
      <button aria-label="Vista general de frames" aria-haspopup="dialog" onClick={() => { learnedTip("overview"); hide(); setOpen(true); }}
        className="flex h-8 w-full items-center justify-center rounded-full text-[10px] font-medium tabular-nums text-[var(--cs-primary)] hover:bg-[var(--cs-surface-highest)]">
        {frames.length > 99 ? <LayoutGrid size={16} /> : number(index) + "/" + frames.length}
      </button>
    </div>
    <AnimatePresence>
      {preview && !open && <motion.div key={preview.id} role="tooltip"
        initial={reduced ? false : { x: -12, scale: .72, opacity: 0, borderRadius: 44 }}
        animate={{ x: 0, scale: 1, opacity: 1, borderRadius: 22 }}
        transition={reduced ? { duration: 0 } : { ...M3_SPRING_SPATIAL, opacity: { duration: .14 } }}
        exit={{ x: -10, scale: .8, opacity: 0, borderRadius: 36,
          transition: { duration: reduced ? 0 : .14, ease: "easeIn" } }}
        className="os-squircle pointer-events-none absolute left-full top-1/2 ml-3 w-[196px] -translate-y-1/2 origin-left bg-[var(--cs-surface-high)] p-2 text-[var(--cs-ink)]">
        <Thumbnail frame={preview} />
        <div className="mt-2 truncate px-1 text-xs">{preview.title}</div>
        <div className="px-1 pb-1 text-[10px] text-[var(--cs-ink-2)]">{preview.width} × {preview.height}</div>
      </motion.div>}
    </AnimatePresence>
    <AnimatePresence>{open && <FrameTray frames={frames} active={active.id} choose={choose} close={() => setOpen(false)} />}</AnimatePresence>
  </nav>;
}
