import { useEffect, useRef, useState } from "react";
import { MousePointer2, Scan, X, ZoomIn } from "lucide-react";
import type { GuideItem } from "../helpGuide";
import { HELP_SCREEN, HELP_TARGETS } from "./screens";

const pct = (n: number, size: number) => (100 * n / size) + "%";

function HelpShot({ item, full = false }: { item: GuideItem; full?: boolean }) {
  const [src, x, y, width, height] = HELP_TARGETS[item.target];
  const overview = item.target === "compare";
  // One screenshot supplies the close-up and its exact position in the full panel.
  const w = full ? HELP_SCREEN.width : Math.max(128, width + 44, (height + 40) * 2);
  const h = full ? HELP_SCREEN.height : w / 2;
  const left = Math.min(HELP_SCREEN.width - w, Math.max(0, x + (width - w) / 2));
  const top = Math.min(HELP_SCREEN.height - h, Math.max(0, y + (height - h) / 2));
  const right = x - left + width;
  const bottom = y - top + height;
  const above = bottom + 16 > h;
  const size = full ? 28 : 20;
  const pointerTop = above ? "calc(" + pct(y - top + 3, h) + " - " + size + "px)" : pct(bottom - 3, h);
  const keepInside = (position: string) => "clamp(3px, " + position + ", 100% - " + (size + 3) + "px)";

  return (
    <span className="os-squircle relative block w-full overflow-hidden rounded-[14px] bg-[var(--cs-canvas)]"
      style={{ aspectRatio: w + " / " + h }}>
      <img src={src} alt={item.title + ". " + item.location} draggable={false}
        loading={full ? "eager" : "lazy"}
        className="pointer-events-none absolute max-w-none select-none"
        style={{ width: pct(HELP_SCREEN.width, w), height: pct(HELP_SCREEN.height, h), left: pct(-left, w), top: pct(-top, h) }} />
      {!overview && (
        <>
          <span aria-hidden="true" data-help-target={item.target}
            className="absolute rounded-[10px] outline-2 outline-[var(--cs-primary-strong)]"
            style={{
              left: pct(x - left - 3, w), top: pct(y - top - 3, h),
              width: pct(width + 6, w), height: pct(height + 6, h)
            }} />
          <MousePointer2 aria-hidden="true" size={size}
            className="absolute fill-[var(--cs-primary)] text-[var(--cs-shell)]"
            style={{ left: keepInside(pct(right - 3, w)), top: keepInside(pointerTop),
              transform: above ? "scaleY(-1)" : undefined }} />
        </>
      )}
    </span>
  );
}

export function GuideList({ items, onPreview }: { items: GuideItem[]; onPreview: (item: GuideItem) => void }) {
  return (
    <dl className="@container os-squircle space-y-6 rounded-[22px] bg-[var(--cs-surface)] p-4 md:p-5">
      {items.map(item => (
        <div key={item.target} className="grid gap-x-5 gap-y-1 @min-[398px]:grid-cols-[minmax(0,1fr)_170px]">
          <dt className="self-end text-[14px] font-semibold leading-snug text-pretty text-[var(--cs-ink)]">{item.title}</dt>
          <dd className="text-[13px] leading-relaxed text-pretty text-[var(--cs-ink-2)]">{item.text}</dd>
          <dd className="mt-2 min-w-0 self-center @min-[398px]:col-start-2 @min-[398px]:row-span-2 @min-[398px]:row-start-1 @min-[398px]:mt-0">
            <button type="button" aria-haspopup="dialog" aria-label={"Ampliar imagen de " + item.title + ". " + item.location}
              onClick={() => onPreview(item)}
              className="os-squircle mx-auto block w-full max-w-[266px] rounded-[14px] text-[var(--cs-primary)] hover:text-[var(--cs-primary-strong)]">
              <HelpShot item={item} />
              <span className="mt-1.5 flex items-center justify-center gap-1.5 px-1 pb-1 text-[11.5px] font-medium leading-snug">
                <ZoomIn aria-hidden="true" size={14} className="shrink-0" />
                {item.location}
              </span>
            </button>
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function GuidePreview({ item, onClose }: { item: GuideItem; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [detail, setDetail] = useState(false);
  useEffect(() => { dialog.current?.showModal(); }, []);
  const ViewIcon = detail ? Scan : ZoomIn;
  const detailWidth = Math.min(680, Math.max(320, (HELP_TARGETS[item.target][3] + 44) * 2));
  return (
    <dialog ref={dialog} aria-labelledby="rq-guide-title" onClose={onClose}
      onKeyDown={event => event.stopPropagation()}
      onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}
      className="os-squircle m-auto max-h-[calc(100dvh-20px)] max-w-[calc(100vw-20px)] rounded-[28px] bg-[var(--cs-shell)] p-0 text-[var(--cs-ink)] backdrop:bg-[var(--cs-canvas)]/80"
      style={{ width: "min(992px, max(420px, 120dvh - 172px))" }}>
      <div className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 id="rq-guide-title" className="text-[15px] font-semibold">{item.title}</h3>
            <p className="mt-1 text-xs text-[var(--cs-ink-2)]">{item.location}</p>
          </div>
          <button type="button" aria-label="Cerrar imagen" onClick={() => dialog.current?.close()}
            className="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--cs-surface-high)] hover:bg-[var(--cs-surface-highest)]">
            <X aria-hidden="true" size={17} />
          </button>
        </div>
        <div className="mx-auto" style={{ maxWidth: detail ? detailWidth : undefined }}>
          <HelpShot item={item} full={!detail} />
        </div>
        <button type="button" onClick={() => setDetail(!detail)}
          className="mx-auto flex min-h-9 items-center justify-center gap-2 rounded-full bg-[var(--cs-secondary-container)] px-4 text-[13px] font-medium text-[var(--cs-on-secondary)] hover:brightness-110">
          <ViewIcon aria-hidden="true" size={16} />
          {detail ? "Ver ubicación" : "Ver de cerca"}
        </button>
      </div>
    </dialog>
  );
}
