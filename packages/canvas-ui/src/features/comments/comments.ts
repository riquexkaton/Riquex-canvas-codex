import { apiFetch } from "../../lib/api";

export async function dispatchComments(target: string | string[]) {
  const response = await apiFetch(
    typeof target === "string" ? `api/comments/${target}/dispatch` : "api/comments/dispatch-batch",
    { method: "POST", body: Array.isArray(target) ? JSON.stringify({ commentIds: target }) : undefined }
  );
  const data = await response.json();
  return response.ok && data.dispatched ? null : data.reason || "No se pudo enviar a Codex.";
}
