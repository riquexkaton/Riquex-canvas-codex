import type { DesignReferenceEntry, WsEvent } from "@riquex/shared";
import { request } from "../../lib/api";
import { useCanvasStore } from "../../store/canvasStore";

type PanelState = Omit<Extract<WsEvent, { type: "state:sync" }>, "type"> & {
  resetId?: string;
  backgroundVersion?: string;
};

type Changes = {
  state?: PanelState;
  reload?: string[];
  referencesFrom?: string;
  selection?: unknown;
  focus?: string | null;
};

// Each mount starts with a full state. A revision becomes reusable only after
// the store accepted it. Local catalog updates invalidate reuse by identity.
export function changesReader() {
  let revision = "";
  let references: DesignReferenceEntry[] | undefined;
  return async function readChanges(initial: boolean) {
    const current = () => useCanvasStore.getState().references;
    const canReuse = !initial && !!revision && references === current();
    const response = await request("api/changes", "GET", {
      initial, revision, catalog: canReuse ? "reuse" : "full"
    });
    const data = response.data as Changes | undefined;
    if (!data || (initial && !data.state)) throw Error("Falta el estado del lienzo.");
    if (data.referencesFrom !== undefined && !canReuse) {
      // A full response is required on first load and after a failed reuse.
      // An incompatible server must not cause an immediate infinite retry.
      throw Error("Falta el catálogo completo de referencias.");
    }
    if (data.referencesFrom !== undefined && (revision !== data.referencesFrom || references !== current())) {
      // A reference was edited while awaiting the response. Keep the last
      // acknowledged revision so the full retry retains the right reload list.
      references = undefined;
      return null;
    }
    return {
      data,
      confirm() {
        revision = window.rqRevision = response.revision ?? "";
        if (data.state) references = current();
      }
    };
  };
}
