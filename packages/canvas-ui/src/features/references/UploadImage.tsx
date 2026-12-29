import { ImagePlus, Loader2, Bookmark, Wand2 } from "lucide-react";
import { CaelestiaSelect } from "../../components/CaelestiaSelect";
import { CATEGORY_OPTIONS, TONE_OPTIONS, REGISTER_OPTIONS } from "./options";
import type { Upload } from "./useUpload";

export function UploadImage({ upload }: { upload: Upload }) {
  const {
    uploadInputRef, handleUploadFile, uploadDataUrl, uploadTitle, setUploadTitle, uploadSourceUrl,
    setUploadSourceUrl, uploadCategory, setUploadCategory, uploadTone, setUploadTone, uploadRegister,
    setUploadRegister, uploadNote, setUploadNote, uploading, handleSaveUpload
  } = upload;
  return (
    <div className="flex flex-1 flex-col overflow-y-auto os-squircle rounded-[20px] bg-[var(--cs-surface)] p-4">
      <div className="m-auto flex w-full flex-col items-center gap-5 md:flex-row">
      <div className="flex w-full min-w-0 flex-1 flex-col">
        <input
          ref={uploadInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => { handleUploadFile(e.target.files?.[0]); e.target.value = ""; }}
        />
        <button type="button"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            handleUploadFile(e.dataTransfer.files?.[0]);
          }}
          onClick={() => uploadInputRef.current?.click()}
          className="mx-auto flex min-h-56 w-full max-w-lg flex-col items-center justify-center gap-3 os-squircle rounded-[20px] border border-dashed border-[var(--cs-ink-3)] p-5 text-center hover:bg-[var(--cs-surface-high)]"
        >
          {uploadDataUrl ? (
            <>
              <img src={uploadDataUrl} alt="Vista previa de la captura" className="max-h-[45vh] w-full os-squircle rounded-xl object-contain" />
              <span className="text-sm text-[var(--cs-primary)]">Cambiar imagen</span>
            </>
          ) : (
            <>
              <ImagePlus className="h-8 w-8 text-[var(--cs-primary)]" />
              <span className="text-lg font-semibold text-[var(--cs-ink)]">Arrastra tu captura aquí</span>
              <span className="text-sm text-[var(--cs-ink-2)]">También puedes pegarla con Ctrl + V</span>
              <span className="mt-2 rounded-full bg-[var(--cs-primary)] px-5 py-3 text-sm font-semibold text-[var(--cs-on-primary)]">Elegir imagen</span>
            </>
          )}
        </button>
      </div>
      {uploadDataUrl && (
      <div className="flex w-full shrink-0 flex-col gap-3 text-xs text-[var(--cs-ink)] md:w-[340px]">
        <label htmlFor="capture-title" className="font-semibold">Nombre de la captura</label>
        <input id="capture-title" required
          type="text"
          value={uploadTitle}
          onChange={(e) => setUploadTitle(e.target.value)}
          placeholder="Título descriptivo…"
          className="h-9 rounded-full bg-[var(--cs-shell)] px-3.5 text-[12px] text-[var(--cs-ink)] placeholder-[var(--cs-ink-3)] focus-visible:outline-[var(--cs-primary)]"
        />
        <details className="os-squircle rounded-2xl bg-[var(--cs-surface-high)] p-3">
          <summary className="cursor-pointer font-medium">Clasificación, enlace y notas</summary>
          <div className="mt-3 flex flex-col gap-3">
            <label htmlFor="capture-source">Enlace de origen (opcional)</label>
            <input id="capture-source"
          value={uploadSourceUrl}
          onChange={(e) => setUploadSourceUrl(e.target.value)}
          placeholder="URL de origen (opcional)…"
          className="h-9 rounded-full bg-[var(--cs-shell)] px-3.5 text-[12px] text-[var(--cs-ink)] placeholder-[var(--cs-ink-3)] focus-visible:outline-[var(--cs-primary)]"
        />
        <div className="grid grid-cols-2 gap-2">
          <span>Categoría</span><span>Tono</span>
          <CaelestiaSelect
            ariaLabel="Categoría"
            value={uploadCategory}
            options={CATEGORY_OPTIONS}
            onChange={setUploadCategory}
          />
          <CaelestiaSelect
            ariaLabel="Tono"
            value={uploadTone}
            options={TONE_OPTIONS}
            onChange={setUploadTone}
          />
        </div>
        <span>Tipo de diseño</span>
        <CaelestiaSelect
          ariaLabel="Registro"
          value={uploadRegister}
          options={REGISTER_OPTIONS}
          onChange={setUploadRegister}
        />
        <label htmlFor="capture-note">Notas (opcional)</label>
        <textarea id="capture-note"
          value={uploadNote}
          onChange={(e) => setUploadNote(e.target.value)}
          placeholder="¿Qué te gusta de este diseño? (opcional)"
          className="os-squircle rounded-[18px] bg-[var(--cs-shell)] p-3 text-[11.5px] text-[var(--cs-ink)] placeholder-[var(--cs-ink-3)] focus-visible:outline-[var(--cs-primary)]"
        />
          </div>
        </details>
        <div className="mt-auto flex flex-col gap-2">
          <button
            type="button"
            disabled={!uploadDataUrl || !uploadTitle.trim() || uploading}
            onClick={() => void handleSaveUpload(false)}
            className="flex h-9 items-center justify-center gap-1.5 rounded-full bg-[var(--cs-primary)] text-[12px] font-semibold text-[var(--cs-on-primary)] disabled:opacity-40"
          >
            {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Bookmark className="h-3.5 w-3.5" />}
            <span>Guardar captura</span>
          </button>
          <button
            type="button"
            disabled={!uploadDataUrl || !uploadTitle.trim() || uploading}
            onClick={() => void handleSaveUpload(true)}
            className="flex h-9 items-center justify-center gap-1.5 rounded-full bg-[var(--cs-secondary-container)] text-[11.5px] font-semibold text-[var(--cs-on-secondary)] disabled:opacity-40"
          >
            <Wand2 className="h-3.5 w-3.5" />
            <span>Guardar y analizar con IA</span>
          </button>
        </div>
      </div>
      )}
      </div>
    </div>
  );
}
