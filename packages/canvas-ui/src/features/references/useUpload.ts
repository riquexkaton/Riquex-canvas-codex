import { useEffect, useRef, useState } from "react";
import type { ReferenceCategory, ReferenceTone, ReferenceRegister } from "@riquex/shared";
import type { Library } from "./useLibrary";
import { postReference } from "./client";

export type Upload = ReturnType<typeof useUpload>;

export function useUpload({ referencesOpen, subView, loadReferences, setSubView, showToast, triggerAiCurate }: Library) {
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const [uploadDataUrl, setUploadDataUrl] = useState<string | null>(null);
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadSourceUrl, setUploadSourceUrl] = useState("");
  const [uploadCategory, setUploadCategory] = useState<ReferenceCategory>("hero");
  const [uploadTone, setUploadTone] = useState<ReferenceTone>("dark");
  const [uploadRegister, setUploadRegister] = useState<ReferenceRegister>("brand");
  const [uploadNote, setUploadNote] = useState("");
  const [uploading, setUploading] = useState(false);

  // Paste image listener when in Upload subview
  useEffect(() => {
    if (!referencesOpen || subView !== "upload") return;
    const onPaste = (e: ClipboardEvent) => {
      const item = Array.from(e.clipboardData?.items ?? []).find((i) =>
        i.type.startsWith("image/")
      );
      const file = item?.getAsFile();
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") {
          setUploadDataUrl(reader.result);
          if (!uploadTitle) setUploadTitle("Captura de referencia");
        }
      };
      reader.readAsDataURL(file);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [referencesOpen, subView, uploadTitle]);

  const handleUploadFile = (file: File | undefined) => {
    if (!file || !file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setUploadDataUrl(reader.result);
        if (!uploadTitle) {
          setUploadTitle(file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "));
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveUpload = async (curateWithAi: boolean) => {
    if (!uploadDataUrl || !uploadTitle.trim() || uploading) return;
    setUploading(true);
    try {
      let host = "captura-local";
      if (uploadSourceUrl.trim()) {
        try {
          host = new URL(
            /^https?:\/\//i.test(uploadSourceUrl.trim())
              ? uploadSourceUrl.trim()
              : `https://${uploadSourceUrl.trim()}`
          ).hostname.replace(/^www\./i, "");
        } catch {
          host = "captura-local";
        }
      }
      const data = await postReference("upload", {
        imageDataUrl: uploadDataUrl,
        title: uploadTitle.trim(),
        sourceUrl: uploadSourceUrl.trim(),
        sourceHostname: host,
        category: uploadCategory,
        register: uploadRegister,
        tone: uploadTone,
        density: "balanced",
        curatedBy: curateWithAi ? "auto" : "user",
        userNotes: uploadNote.trim()
      });
      if (data.ok && data.reference) {
        void loadReferences();
        setUploadDataUrl(null);
        setUploadTitle("");
        setUploadSourceUrl("");
        setUploadNote("");
        setSubView("gallery");
        showToast("Captura guardada en tu biblioteca global", "success");
        if (curateWithAi) {
          void triggerAiCurate([data.reference.id]);
        }
      } else {
        showToast(data?.error || "No se pudo guardar la captura.", "error");
      }
    } finally {
      setUploading(false);
    }
  };

  return {
    uploadInputRef, handleUploadFile, uploadDataUrl, uploadTitle, setUploadTitle, uploadSourceUrl,
    setUploadSourceUrl, uploadCategory, setUploadCategory, uploadTone, setUploadTone, uploadRegister,
    setUploadRegister, uploadNote, setUploadNote, uploading, handleSaveUpload
  };
}
