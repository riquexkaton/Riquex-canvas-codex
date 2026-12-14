import { useEffect, useRef } from "react";
import { apiFetch } from "../../lib/api";
import { useCanvasStore } from "../../store/canvasStore";
import { mountControls } from "./controls";
import { editSource } from "./source";

export function FormatEditor({
  frame,
  id,
  close,
}: {
  frame: HTMLIFrameElement;
  id: string;
  close: () => void;
}) {
  const layer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const overlay = layer.current!;
    const toast = useCanvasStore.getState().showToast;
    const url = "api/prototypes/" + encodeURIComponent(id) + "/html";
    const host = document.createElement("div");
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
      done = false,
      raf = 0;
    let edit: ReturnType<typeof editSource>;
    let selected: HTMLElement | undefined;
    let rect: DOMRect;
    let observer: MutationObserver | undefined;
    const session = crypto.randomUUID();
    const send = (action: string, payload = {}) =>
      frame.contentWindow?.postMessage(
        { type: "rq:format", session, action, ...payload },
        "*",
      );
    let timer: number | undefined;
    function cancel() {
      if (!busy) close();
    }
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        cancel();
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
      Object.assign(outline.style, {
        left: x + "px",
        top: y + "px",
        width: w + "px",
        height: h + "px",
      });
      const below = y < 370 && innerHeight - y - h > y;
      const top = Math.min(
        innerHeight - 58,
        Math.max(10, below ? y + h + 14 : y - 62),
      );
      host.classList.toggle("below", below);
      host.style.top = top + "px";
      host.style.left =
        Math.max(
          8,
          Math.min(
            innerWidth - host.offsetWidth - 8,
            x + (w - host.offsetWidth) / 2,
          ),
        ) + "px";
      host.style.setProperty(
        "--space",
        Math.max(90, below ? innerHeight - top - 65 : top - 17) + "px",
      );
      raf = requestAnimationFrame(position);
    }
    async function pick(e: MouseEvent) {
      e.stopPropagation();
      if (busy) return;
      if (selected) {
        cancel();
        return;
      }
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
        selected = el;
        async function save() {
          if (busy || !edit) return;
          const next = edit.render();
          if (next === html) {
            cancel();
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
              close();
              return;
            }
            if (!saved.saved) throw Error();
            done = true;
            close();
            toast("Formato guardado", "success");
          } catch {
            toast("No se pudo guardar el formato.", "error");
          } finally {
            busy = false;
            host.inert = false;
          }
        }
        document.body.append(outline, host);
        mountControls(
          host,
          el,
          edit.text,
          edit.restore,
          save,
          cancel,
          msg.style,
        );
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
        close();
      } finally {
        busy = false;
      }
    }
    host.addEventListener("keydown", (e) => e.stopPropagation());
    function outside(e: PointerEvent) {
      if (
        !e.composedPath().includes(host) &&
        !e.composedPath().includes(overlay) &&
        !(e.target as Element).closest(
          '[aria-label="Editar formato"][aria-pressed="true"]',
        )
      )
        cancel();
    }
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("message", receive);
    overlay.addEventListener("click", pick);
    window.addEventListener("keydown", key, true);
    return () => {
      active = false;
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      window.removeEventListener("message", receive);
      observer?.disconnect();
      send(done ? "commit" : "cancel");
      host.remove();
      outline.remove();
      window.removeEventListener("keydown", key, true);
      document.removeEventListener("pointerdown", outside, true);
      overlay.removeEventListener("click", pick);
    };
  }, [frame, id, close]);
  return (
    <div
      ref={layer}
      className="nodrag nopan absolute inset-0 z-30 cursor-crosshair"
      onDoubleClick={(e) => e.stopPropagation()}
    />
  );
}
