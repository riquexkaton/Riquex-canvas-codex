import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { detectImpeccableSlashCommand, isReadOnlyImpeccableCommand, type ImpeccableCommand } from "@riquex/shared";
import { applyPromptReply, canSubmit, focusCreatedFrame, sendPrompt } from "./send";
import { usePromptDraft } from "./usePromptDraft";

export type Prompt = ReturnType<typeof usePrompt>;

export function usePrompt() {
  const draft = usePromptDraft();
  const {
    pinnedReferenceIds, text, attachments, intentMode, manualTargetId, selectedProto, activeConversationId,
    referenceMode, viewport, interactive, useCuratedReferences, setTargetMenuOpen, setLauncherOpen,
    setText, setIntentMode, setManualTargetId, setAttachments, clearPinnedReferences, explicitEditProto,
    showToast, linkedPrototypes, textareaRef, isPromptReady
  } = draft;
  const [result, setResult] = useState<"sent" | "error" | null>(null);
  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setResult(null), 1100);
    return () => clearTimeout(timer);
  }, [result]);
  const [sending, setSending] = useState(false);
  // Collapse immediately, but keep the complete request available for retry.
  // A late acknowledgement must not clear another draft or its references.
  const draftVersion = useRef(0);
  const submission = useRef<{ version: number; at: number } | null>(null);
  const pinnedKey = JSON.stringify(pinnedReferenceIds);
  useLayoutEffect(() => () => { draftVersion.current++; }, [
    text, attachments, intentMode, manualTargetId, selectedProto?.id, activeConversationId,
    pinnedKey, referenceMode, viewport, interactive, useCuratedReferences
  ]);
  const beginSend = (includeAttachments: boolean) => {
    const version = draftVersion.current;
    setTargetMenuOpen(false);
    setLauncherOpen(false);
    setResult(null);
    setSending(true);
    return () => {
      setResult("sent");
      if (draftVersion.current !== version) return;
      submission.current = null;
      setText("");
      setIntentMode("auto");
      setManualTargetId(null);
      if (includeAttachments) {
        setAttachments([]);
        clearPinnedReferences();
      }
    };
  };

  const missingEditTarget = intentMode === "edit" && !explicitEditProto;
  const executeImpeccableCommand = async (
    command: ImpeccableCommand,
    extraPrompt?: string
  ) => {
    if (!canSubmit(sending)) return;
    if (missingEditTarget) {
      showToast("El frame elegido ya no está disponible. Elige otro destino.", "warn");
      return;
    }
    const hintTarget = explicitEditProto ?? selectedProto;
    const targetConvId = hintTarget?.linkedConversationId ?? activeConversationId;
    if (!targetConvId) {
      showToast("Vincula un frame al chat para ejecutar comandos de Impeccable.", "warn");
      return;
    }
    if (isReadOnlyImpeccableCommand(command) && linkedPrototypes.length === 0 && !hintTarget) {
      showToast(`Crea primero un frame para ejecutar /${command}.`, "warn");
      return;
    }
    const targetId = intentMode === "create" ? null : hintTarget?.id ?? null;
    const effectiveMode = intentMode;

    const confirmSend = beginSend(false);
    try {
      const data = await sendPrompt("api/impeccable/run", {
        command,
        prototypeId: targetId,
        conversationId: targetConvId,
        customPrompt: extraPrompt || undefined,
        viewport,
        interactive,
        intentMode: effectiveMode
      });
      if (data.dispatched) {
        confirmSend();
        if (data.prototype && typeof data.prototype.id === "string") {
          focusCreatedFrame(data.prototype);
        }
        showToast(
          data.isNewFrame
            ? `Generando nuevo frame con Impeccable /${command}…`
            : `Impeccable /${command} enviado a Codex`,
          "success"
        );
      } else {
        setResult("error");
        showToast(data.reason || "No se pudo ejecutar Impeccable.", "warn");
      }
    } catch {
      setResult("error");
      showToast("Error de red al ejecutar Impeccable.", "error");
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const liveRawText = textareaRef.current?.value ?? text;
    const trimmed = liveRawText.trim();
    // AnimatePresence keeps the old form and its handlers alive during exit.
    if ((!trimmed && attachments.length === 0) || !canSubmit(sending)) return;

    // A fuzzy suggestion is never an instruction to run the command.
    const match = detectImpeccableSlashCommand(liveRawText);
    if (match) {
      await executeImpeccableCommand(match.command, match.rest);
      return;
    }

    if (!isPromptReady) {
      showToast("Vincula una conversación al canvas para escribirle a Codex.", "warn");
      return;
    }

    if (missingEditTarget) {
      showToast("El frame elegido ya no está disponible. Elige otro destino.", "warn");
      return;
    }
    const effectiveSelectedId =
      intentMode === "edit"
        ? explicitEditProto?.id ?? null
        : intentMode === "create"
          ? null
          : selectedProto?.id ?? null;

    // A retry of the same draft includes the time spent waiting for the first send.
    if (submission.current?.version !== draftVersion.current) {
      submission.current = { version: draftVersion.current, at: Date.now() };
    }
    const requestPayload = {
      submittedAt: submission.current.at,
      conversationId: activeConversationId,
      prompt: trimmed,
      viewport,
      interactive,
      intentMode,
      useCuratedReferences,
      pinnedReferenceIds,
      referenceMode,
      selectedPrototypeId: effectiveSelectedId,
      images: attachments.map((a) => ({ name: a.name, dataUrl: a.dataUrl }))
    };

    const confirmSend = beginSend(true);
    try {
      const data = await sendPrompt("api/prompt", requestPayload);
      if (data.dispatched) {
        confirmSend();
        applyPromptReply(data, requestPayload);
      } else if (data.cancelled) {
        // Cancelled via Detener during grace window
      } else {
        setResult("error");
        showToast(data.reason || "No se pudo enviar el mensaje.", "warn");
      }
    } catch {
      setResult("error");
      showToast("Error de red al enviar el mensaje.", "error");
    } finally {
      setSending(false);
    }
  };

  return { ...draft, sending, result, executeImpeccableCommand, handleSubmit };
}
