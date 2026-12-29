import { useState } from "react";
import { FileCode2, ExternalLink } from "lucide-react";
import { apiUrl } from "../../lib/api";
import type { DesignReferenceEntry } from "@riquex/shared";

function sectionImageUrl(refId: string, imgPath: string): string {
  const fileName = imgPath.split(/[\\/]/).pop() || "sec-01.jpg";
  return apiUrl(
    `api/references/${encodeURIComponent(refId)}/section-image/${encodeURIComponent(fileName)}`
  );
}

export function ReferencePreview({ selectedRef }: { selectedRef: DesignReferenceEntry }) {
  const [activePreviewUrl, setActivePreviewUrl] = useState<string | null>(null);
  const swatches = selectedRef
    ? [
        { label: "bg", hex: selectedRef.metrics.backgroundColor },
        { label: "ink", hex: selectedRef.metrics.textColor },
        { label: "muted", hex: selectedRef.metrics.mutedTextColor },
        { label: "accent", hex: selectedRef.metrics.accentColor },
        { label: "border", hex: selectedRef.metrics.borderColor }
      ].filter((s) => Boolean(s.hex))
    : [];

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2">
      <div className="os-squircle overflow-hidden rounded-[20px] bg-[var(--cs-surface)]">
        <img
          src={
            activePreviewUrl ||
            apiUrl(
              `api/references/${encodeURIComponent(selectedRef.id)}/image?v=${encodeURIComponent(selectedRef.updatedAt)}`
            )
          }
          alt={selectedRef.title}
          className="max-h-[430px] w-full bg-[var(--cs-canvas)] object-contain"
        />
      </div>

      {/* Strip of Retina Section Crops for Full-Page entries */}
      {selectedRef.sectionImagePaths && selectedRef.sectionImagePaths.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setActivePreviewUrl(null)}
            className={`os-squircle shrink-0 rounded-[12px] px-3 py-1.5 text-[10.5px] font-medium transition-colors ${
              !activePreviewUrl
                ? "bg-[var(--cs-secondary-container)] text-[var(--cs-on-secondary)]"
                : "bg-[var(--cs-surface)] text-[var(--cs-ink-2)] hover:bg-[var(--cs-surface-high)] hover:text-[var(--cs-ink)]"
            }`}
          >
            Overview
          </button>
          {selectedRef.sectionImagePaths.map((imgPath, idx) => {
            const url = sectionImageUrl(selectedRef.id, imgPath);
            const active = activePreviewUrl === url;
            return (
              <button
                key={imgPath}
                type="button"
                onClick={() => setActivePreviewUrl(url)}
                className={`os-squircle relative h-12 w-20 shrink-0 overflow-hidden rounded-[12px] p-0.5 transition ${
                  active
                    ? "bg-[var(--cs-primary)]"
                    : "bg-[var(--cs-surface)] opacity-80 hover:opacity-100"
                }`}
              >
                <img
                  src={url}
                  alt={`Banda ${idx + 1}`}
                  className="h-full w-full os-squircle rounded-[10px] object-cover object-top"
                />
                <span className="absolute bottom-1 right-1 rounded-full bg-[var(--cs-shell)]/90 px-1.5 font-mono text-[9px] text-[var(--cs-ink)]">
                  {String(idx + 1).padStart(2, "0")}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Metrics + Color Swatches Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 os-squircle rounded-[16px] bg-[var(--cs-surface)] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--cs-ink-2)]">
          <span className="font-mono text-[var(--cs-ink)]">
            {selectedRef.metrics.width}×{selectedRef.metrics.height}px
          </span>
          <span>·</span>
          <span>{selectedRef.metrics.layoutType}</span>
          {selectedRef.metrics.fontFamilies[0] && (
            <>
              <span>·</span>
              <span>{selectedRef.metrics.fontFamilies.slice(0, 2).join(" + ")}</span>
            </>
          )}
          <span>·</span>
          <span>radius {selectedRef.metrics.borderRadius}</span>
          {selectedRef.skeletonHtmlPath && (
            <>
              <span>·</span>
              <span className="inline-flex items-center gap-1 text-[var(--cs-primary)]">
                <FileCode2 className="h-3 w-3" />
                skeleton
              </span>
            </>
          )}
        </div>
        {selectedRef.sourceUrl && (
          <a
            href={selectedRef.sourceUrl}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1 text-[11px] font-medium text-[var(--cs-primary)] hover:underline"
          >
            <span>Abrir sitio</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>

      {swatches.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 os-squircle rounded-[16px] bg-[var(--cs-surface)] px-4 py-2">
          {swatches.map((sw) => (
            <div key={sw.label} className="flex items-center gap-1.5 rounded-full bg-[var(--cs-shell)] px-2.5 py-1 text-[10.5px]">
              <span
                className="h-3 w-3 rounded-full"
                style={{ backgroundColor: sw.hex }}
              />
              <span className="text-[var(--cs-ink-3)]">{sw.label}</span>
              <code className="font-mono text-[var(--cs-ink)]">{sw.hex}</code>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
