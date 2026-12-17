import { flushSync } from "react-dom";
import { dominantAccent } from "../lib/color";
import { create } from "zustand";
import { apiFetch } from "../lib/api";
import { useCanvasStore } from "../store/canvasStore";

type Background = { image: string; version: string; busy: boolean };
const useBackground = create<Background>(() => ({ image: "", version: "", busy: false }));
let requestId = 0;

export async function syncBackground(version?: string) {
  const current = useBackground.getState();
  if (current.busy || current.version === version) return;
  const id = ++requestId;
  const res = await apiFetch("api/background");
  if (!res.ok) return;
  const data = await res.json();
  if (id === requestId) useBackground.setState(data);
}

async function optimize(file: File) {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 20 * 1024 * 1024)
    throw Error("Elige una imagen PNG, JPG o WebP de hasta 20 MB.");
  const bitmap = await createImageBitmap(file).catch(() => { throw Error("No se pudo leer la imagen."); });
  try {
    const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const sample = document.createElement("canvas");
    sample.width = sample.height = 64;
    const ctx = sample.getContext("2d")!;
    ctx.drawImage(bitmap, 0, 0, 64, 64);
    const accent = dominantAccent(ctx.getImageData(0, 0, 64, 64).data);
    return { image: canvas.toDataURL("image/webp", .78), accent };
  } finally { bitmap.close(); }
}

async function save(file?: File) {
  if (useBackground.getState().busy) return;
  ++requestId;
  useBackground.setState({ busy: true });
  try {
    const { image, accent } = file ? await optimize(file) : { image: "", accent: null };
    if (image) {
      const next = new Image();
      next.src = image;
      await next.decode();
    }
    const res = await apiFetch("api/background", {
      method: file ? "POST" : "DELETE", body: JSON.stringify({ image })
    });
    if (!res.ok) throw Error("No se pudo guardar el fondo.");
    const { version } = await res.json();
    const apply = () => {
      useBackground.setState({ image, version });
      if (accent) useCanvasStore.getState().setAccent(accent.hue, accent.intensity);
    };
    if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      // Snapshot both the wallpaper and the tonal controls in the same paint.
      const root = document.documentElement;
      root.classList.add("rq-theme-fade");
      try {
        const transition = document.startViewTransition(() => flushSync(apply));
        await transition.finished;
      } finally {
        root.classList.remove("rq-theme-fade");
      }
    } else {
      apply();
    }
  } catch (error) {
    useCanvasStore.getState().showToast(error instanceof Error ? error.message : "Error al guardar", "error");
  } finally { useBackground.setState({ busy: false }); }
}

export function CanvasBackground() {
  const image = useBackground(s => s.image);
  return image ? <img alt="" className="rq-backdrop" src={image} draggable={false} /> : null;
}

// Match the wallpaper on the bezel even when a bright frame is under the dock.
export function DockSurface() {
  const translucent = useCanvasStore(s => s.translucentUI);
  return (
    <div aria-hidden="true" className="rq-dock-surface">
      {translucent && <div className="rq-dock-edge"><CanvasBackground /></div>}
    </div>
  );
}

export function BackgroundPicker() {
  const { image, busy } = useBackground();
  return (
    <div className="flex flex-wrap items-center gap-3">
      {image && <img alt="" src={image} className="h-11 w-14 os-squircle rounded-xl object-cover" />}
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium text-[var(--cs-ink)]">Fondo del canvas</div>
        <div className="text-[11px] text-[var(--cs-ink-2)]">
          PNG, JPG o WebP · Hasta 20 MB<br />Al subir una foto, el tema adopta su color dominante.
        </div>
      </div>
      <div className="flex items-center gap-2 text-xs font-medium">
        {image && <button type="button" disabled={busy} onClick={() => void save()} className="rounded-full px-2 py-2 text-[var(--cs-ink)] hover:bg-[var(--cs-surface-high)]">Quitar</button>}
        <label className="cursor-pointer rounded-full bg-[var(--cs-primary)] px-3 py-2 text-[var(--cs-on-primary)] focus-within:ring-2">
          {busy ? "Guardando…" : image ? "Cambiar" : "Elegir imagen"}
          <input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" disabled={busy}
            onChange={e => {
              const file = e.currentTarget.files?.[0];
              e.currentTarget.value = "";
              if (file) void save(file);
            }} />
        </label>
      </div>
    </div>
  );
}
