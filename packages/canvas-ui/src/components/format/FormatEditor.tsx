import { useEffect, useRef } from "react";
import { apiFetch } from "../../lib/api";
import { useCanvasStore } from "../../store/canvasStore";
import { mountControls } from "./controls";
import { editSource } from "./source";

export function FormatEditor({
  frame,
  id,
  close,
  onEditing,
}: {
  frame: HTMLIFrameElement;
  id: string;
  close: () => void;
  onEditing?: (editing: boolean) => void;
}) {
  const layer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const overlay = layer.current!;
    const toast = useCanvasStore.getState().showToast;
    const url = "api/prototypes/" + encodeURIComponent(id) + "/html";
    let host = document.createElement("div");
    const outline = document.createElement("div");
    Object.assign(host.style, { position: "fixed", zIndex: "10000" });
    Object.assign(outline.style, {
      position: "fixed",
      pointerEvents: "none",
      outline: "2px solid var(--cs-primary)",
      outlineOffset: "3px",
      zIndex: "9999",
    });
    let active = true,
      busy = false,
      raf = 0;
    let edit: ReturnType<typeof editSource>;
    let controls: ReturnType<typeof mountControls> | undefined;
    let originalHtml = "";
    function dirty() {
      return (
        !!edit && (edit.render() !== originalHtml || !!controls?.invalid())
      );
    }
    let selected: HTMLElement | undefined;
    let rect: DOMRect;
    let observer: MutationObserver | undefined;
    let session = crypto.randomUUID();
    const send = (action: string, payload = {}) =>
      frame.contentWindow?.postMessage(
        { type: "rq:format", session, action, ...payload },
        "*",
      );
    let timer: number | undefined;
    let lastBounds: number[] | undefined;
    // The tool stays armed independently of the current selection.
    function release(commit = false) {
      observer?.disconnect();
      cancelAnimationFrame(raf);
      lastBounds = undefined;
      clearTimeout(timer);
      send(commit ? "commit" : "cancel");
      session = crypto.randomUUID();
      controls = undefined;
      selected = undefined;
      onEditing?.(false);
      edit = undefined;
      outline.remove();
      host.remove();
    }
    function cancel() {
      if (busy) return;
      if (dirty()) controls?.confirm(() => release());
      else release();
    }
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        if (selected || busy) {
          e.stopImmediatePropagation();
          if (!controls?.escape()) cancel();
        } else if (!document.querySelector("[data-format-selection]")) close();
      }
      if (e.key === "Escape") e.stopPropagation();
    }
    function position() {
      if (!active || !selected) return;
      const box = frame.getBoundingClientRect(),
        r = rect;
      const scale = box.width / frame.offsetWidth;
      const x = box.left + r.left * scale,
        y = box.top + r.top * scale,
        w = r.width * scale,
        h = r.height * scale;
      // Read geometry together. Avoid invalidating layout on every idle frame.
      const width = host.offsetWidth;
      const bounds = [x, y, w, h, box.top, width, innerWidth, innerHeight];
      raf = requestAnimationFrame(position);
      const previous = lastBounds;
      if (previous && bounds.every((value, i) => previous[i] === value)) return;
      lastBounds = bounds;
      Object.assign(outline.style, {
        left: x + "px",
        top: y + "px",
        width: w + "px",
        height: h + "px",
      });
      // Keep Play's controls accessible even when the selection fills the viewport.
      const ceiling = frame.hasAttribute("data-player-prototype-id")
        ? Math.max(68, box.top + 60)
        : 12;
      const aboveSpace = y - ceiling - 62;
      const belowSpace = innerHeight - y - h - 74;
      const dock = aboveSpace < 200 && belowSpace < 200;
      const below = !dock && aboveSpace < 300 && belowSpace > aboveSpace;
      const top = dock ? innerHeight - 76 : below ? y + h + 14 : y - 62;
      host.classList.toggle("below", below);
      host.classList.toggle(
        "short",
        (below ? innerHeight - top - 65 : top - ceiling - 7) < 285,
      );
      host.style.top = top + "px";
      const hostLeft = Math.max(8, Math.min(innerWidth - width - 8, x + (w - width) / 2));
      host.style.left = hostLeft + "px";
      const center = hostLeft + width / 2;
      const left = center - 148;
      const right = innerWidth - center - 148;
      const side = Math.max(left,right) < 312 ? "stack" : right >= left ? "right" : "left";
      if (host.dataset.menuSide !== side) host.dataset.menuSide = side;
      host.style.setProperty(
        "--space",
        Math.max(90, below ? innerHeight - top - 65 : top - ceiling - 7) + "px",
      );
    }
    async function pick(e: MouseEvent) {
      e.stopPropagation();
      if (busy) return;
      if (selected) release();
      const box = frame.getBoundingClientRect();
      busy = true;
      send("pick", {
        x: ((e.clientX - box.left) * frame.offsetWidth) / box.width,
        y: ((e.clientY - box.top) * frame.offsetHeight) / box.height,
      });
      timer = window.setTimeout(() => {
        busy = false;
        toast("Recarga el panel para activar el editor.", "warn");
      }, 2000);
    }
    async function receive(event: MessageEvent) {
      const msg = event.data;
      if (
        event.source !== frame.contentWindow ||
        msg?.type !== "rq:format-result" ||
        msg.session !== session
      )
        return;
      if (msg.action === "bounds") {
        rect = msg.rect;
        return;
      }
      if (msg.action === "font") {
        if (typeof msg.warning === "string") controls?.fontWarning(msg.warning.slice(0, 220));
        return;
      }
      if (!busy || selected || msg.action !== "pick") return;
      clearTimeout(timer);
      try {
        if (!msg.path?.length) return;
        const response = await apiFetch(url);
        if (!response.ok) throw Error();
        const html = await response.text();
        const doc = new DOMParser().parseFromString(html, "text/html");
        let el = doc.body;
        for (const index of msg.path) el = el?.children[index] as HTMLElement;
        if (
          !el ||
          el.localName !== msg.tag ||
          el.id !== msg.id ||
          el.textContent !== msg.content
        ) {
          toast("Elige un elemento estático del HTML.", "warn");
          return;
        }
        rect = msg.rect;
        if (!active) return;
        edit = editSource(html, el);
        if (!edit) {
          toast(
            "Selecciona un elemento definido en el HTML del frame.",
            "warn",
          );
          return;
        }
        originalHtml = html;
        selected = el;
        onEditing?.(true);
        async function save() {
          if (busy || !edit || !controls?.validate()) return;
          const next = edit.render();
          if (next === html) {
            release();
            return;
          }
          busy = true;
          host.inert = true;
          try {
            const res = await apiFetch(url, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ html: next, originalHtml: html }),
            });
            if (!res.ok) throw Error();
            const saved = await res.json();
            if (saved.conflict) {
              toast(
                "El frame cambió. Vuelve a seleccionar el elemento.",
                "warn",
              );
              return;
            }
            if (!saved.saved) throw Error();
            release(true);
            toast("Formato guardado", "success");
          } catch {
            toast("No se pudo guardar el formato.", "error");
          } finally {
            busy = false;
            host.inert = false;
          }
        }
        host = host.cloneNode(false) as HTMLDivElement;
        host.inert = false;
        host.dataset.formatSelection = id;
        host.addEventListener("keydown", (e) => e.stopPropagation());
        document.body.append(outline, host);
        controls = mountControls(
          host,
          el,
          edit.text,
          edit.restore,
          save,
          cancel,
          msg.style,
          Array.isArray(msg.families) ? msg.families.slice(0, 32).filter(
            (name: unknown) => typeof name === "string" && name.length <= 90,
          ) : [],
        );
        send("font");
        observer = new MutationObserver(() =>
          send("preview", {
            style: el.getAttribute("style"),
            text: edit?.text?.data,
          }),
        );
        observer.observe(el, {
          characterData: true,
          attributes: true,
          subtree: true,
        });
        position();
      } catch {
        toast("No se pudo abrir el editor de formato.", "error");
        release();
      } finally {
        busy = false;
      }
    }

    // Intercept a change of selection before another frame can start a pick.
    function outside(e: MouseEvent) {
      if (!selected || e.composedPath().includes(host)) return;
      if (busy || dirty()) {
        e.stopImmediatePropagation();
        e.preventDefault();
        if (!busy)
          controls?.confirm(() => {
            release();
            if (e.target === overlay) void pick(e);
          });
      } else if (!e.composedPath().includes(overlay)) release();
    }
    document.addEventListener("click", outside, true);
    window.addEventListener("message", receive);
    overlay.addEventListener("click", pick);
    window.addEventListener("keydown", key, true);
    return () => {
      active = false;
      window.removeEventListener("message", receive);
      release();
      window.removeEventListener("keydown", key, true);
      document.removeEventListener("click", outside, true);
      overlay.removeEventListener("click", pick);
    };
  }, [frame, id, close, onEditing]);
  return (
    <div
      ref={layer}
      className="nodrag nopan absolute inset-0 z-30 cursor-crosshair"
      onDoubleClick={(e) => e.stopPropagation()}
    />
  );
}
