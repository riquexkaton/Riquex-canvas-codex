import type { DesignReferenceEntry, ReferenceRequests, UrlExtractionResult } from "@riquex/shared";
import { apiFetch } from "../../lib/api";

type ReferenceResponse = {
  ok?: boolean;
  error?: string;
  reference?: DesignReferenceEntry;
  extraction?: UrlExtractionResult;
};

export async function postReference<K extends keyof ReferenceRequests>(
  action: K, body: ReferenceRequests[K]
): Promise<ReferenceResponse> {
  const response = await apiFetch("api/references/" + action, {
    method: "POST", body: JSON.stringify(body)
  });
  const data: ReferenceResponse = await response.json().catch(() => ({}));
  return response.ok ? data : { error: data.error };
}
