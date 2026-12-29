import { useEffect, useMemo, useRef, useState } from "react";
import { IMPECCABLE_COMMANDS, type PromptIntentMode } from "@riquex/shared";
import { MAX_IMAGES, compressReferenceImage, type PromptAttachment } from "./attachments";
import { usePromptSelection } from "./selectors";

export function usePromptDraft() {
  const selection = usePromptSelection();
  const { prototypes, activeConversationId, selectedPrototypeIds, pinnedReferenceIds,
    references, agentapiAvailable, launcherOpen, showToast } = selection;
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState("");
  const [attachments, setAttachments] = useState<PromptAttachment[]>([]);
  const [intentMode, setIntentMode] = useState<PromptIntentMode>("auto");
  const [manualTargetId, setManualTargetId] = useState<string | null>(null);
  const [targetMenuOpen, setTargetMenuOpen] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const linkedPrototypes = useMemo(
    () =>
      activeConversationId
        ? prototypes.filter((p) => p.linkedConversationId === activeConversationId)
        : [],
    [prototypes, activeConversationId]
  );

  const selectedProto =
    selectedPrototypeIds.length === 1
      ? linkedPrototypes.find((p) => p.id === selectedPrototypeIds[0]) ??
        prototypes.find((p) => p.id === selectedPrototypeIds[0]) ??
        null
      : null;

  const manualTargetProto = manualTargetId
    ? linkedPrototypes.find((p) => p.id === manualTargetId) ??
      prototypes.find((p) => p.id === manualTargetId) ??
      null
    : null;

  const explicitEditProto = intentMode === "edit" ? (manualTargetId ? manualTargetProto : selectedProto) : null;

  useEffect(() => {
    setIntentMode("auto");
    setManualTargetId(null);
    setTargetMenuOpen(false);
  }, [selectedProto?.id, activeConversationId]);

  useEffect(() => {
    if (!launcherOpen) setTargetMenuOpen(false);
  }, [launcherOpen]);

  const pinnedRefObjects = useMemo(
    () =>
      pinnedReferenceIds
        .map((id) => references.find((r) => r.id === id))
        .filter((r): r is NonNullable<typeof r> => Boolean(r)),
    [pinnedReferenceIds, references]
  );

  // Optional `/command` Impeccable autocomplete (runs ONLY when user types `/`)
  const trimmedStart = text.trimStart();
  const isSlashMode = trimmedStart.startsWith("/");
  const slashToken = isSlashMode ? trimmedStart.slice(1).split(/\s+/)[0].toLowerCase() : "";
  const slashRest = isSlashMode ? trimmedStart.slice(1 + slashToken.length).trim() : "";

  const matchingCommands = useMemo(() => {
    if (!isSlashMode) return [];
    return IMPECCABLE_COMMANDS.filter(
      (c) =>
        !slashToken ||
        c.id.includes(slashToken) ||
        c.label.toLowerCase().includes(slashToken) ||
        c.shortDesc.toLowerCase().includes(slashToken)
    ).slice(0, 5);
  }, [isSlashMode, slashToken]);

  const isPromptReady = Boolean(activeConversationId || agentapiAvailable);
  const addImageFiles = async (files: FileList | File[]) => {
    const list = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (list.length === 0) return;
    const slots = Math.max(0, MAX_IMAGES - attachments.length);
    if (slots === 0) {
      showToast(`Máximo ${MAX_IMAGES} imágenes por prompt.`, "info");
      return;
    }
    const next: PromptAttachment[] = [];
    for (const file of list.slice(0, slots)) {
      if (file.size > 15 * 1024 * 1024) {
        showToast(`"${file.name}" supera 15 MB y fue omitida.`, "warn");
        continue;
      }
      const dataUrl = await compressReferenceImage(file);
      if (dataUrl) {
        next.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: file.name || "referencia.webp",
          dataUrl
        });
      }
    }
    if (next.length > 0) {
      setAttachments((prev) => [...prev, ...next].slice(0, MAX_IMAGES));
    }
  };

  const removeAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  };

  return {
    ...selection, textareaRef, text, setText, attachments, setAttachments, addImageFiles, removeAttachment,
    intentMode, setIntentMode, manualTargetId, setManualTargetId, targetMenuOpen, setTargetMenuOpen,
    isDraggingFile, setIsDraggingFile, selectedProto, linkedPrototypes, explicitEditProto, pinnedRefObjects,
    isSlashMode, slashRest, matchingCommands, isPromptReady
  };
}
