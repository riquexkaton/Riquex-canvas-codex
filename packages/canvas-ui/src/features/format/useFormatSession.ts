import { useCallback, useState } from "react";

// Polling may announce a newer HTML while the inspector still owns a local
// edit. Keep its document mounted until commit/discard. The save precondition
// is still the original source, and the latest reload is applied on release.
export function useFormatSession(id: string | undefined, latest: number, onEditing?: (value: boolean) => void) {
  const [held, hold] = useState<{ id: string; token: number } | null>(null);
  const reloadToken = held && held.id === id ? held.token : latest;
  const trackEditing = useCallback((editing: boolean) => {
    hold(editing && id ? { id, token: reloadToken } : null);
    onEditing?.(editing);
  }, [id, reloadToken, onEditing]);
  return { reloadToken, trackEditing };
}
