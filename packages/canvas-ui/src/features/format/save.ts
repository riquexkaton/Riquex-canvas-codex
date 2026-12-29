import { apiFetch } from "../../lib/api";

const htmlPath = (id: string) => `api/prototypes/${encodeURIComponent(id)}/html`;

export async function readFormatSource(id: string): Promise<string> {
  const response = await apiFetch(htmlPath(id));
  if (!response.ok) throw Error("No se pudo leer el HTML del frame.");
  return response.text();
}

export type FormatResult = "unchanged" | "conflict" | "saved";

// The HTML used for the pick is the write precondition. Never silently retry
// against a newer document or start a generation review from the format tool.
export async function saveFormat(
  id: string,
  originalHtml: string,
  html: string
): Promise<FormatResult> {
  if (html === originalHtml) return "unchanged";
  const response = await apiFetch(htmlPath(id), {
    method: "POST",
    body: JSON.stringify({ html, originalHtml })
  });
  if (!response.ok) throw Error("No se pudo guardar el formato.");
  const result: { saved?: boolean; conflict?: boolean } = await response.json();
  if (result.conflict === true) return "conflict";
  if (result.saved !== true) throw Error("Falta la confirmación de guardado.");
  return "saved";
}
