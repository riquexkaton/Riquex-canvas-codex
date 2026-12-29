import type { PrototypeMeta } from "@riquex/shared";

// Unchanged rows may arrive again in a snapshot.
// Preserve identities so selectors and React Flow can skip the other rows.
export function reconcile<T extends { id: string }>(previous: T[], incoming: T[]) {
  if (!previous.length) return incoming.length ? incoming : previous;
  const byId = new Map(previous.map(row => [row.id, row]));
  const next = incoming.map(row => {
    const old = byId.get(row.id);
    return old && JSON.stringify(old) === JSON.stringify(row) ? old : row;
  });
  return next.length === previous.length && next.every((row, i) => previous[i] === row) ? previous : next;
}

export function retainFrames<T>(values: Record<string, T>, ids: Set<string>) {
  const deleted = Object.keys(values).filter(id => !ids.has(id));
  if (!deleted.length) return values;
  const next = { ...values };
  for (const id of deleted) delete next[id];
  return next;
}

// Server acknowledgements can change the timestamp without changing the edit.
export function sameHistory(before: PrototypeMeta[], after: PrototypeMeta[]) {
  if (before === after) return true;
  return before.length === after.length && before.every((p, i) => {
    const next = after[i];
    if (p === next) return true;
    if (p.id !== next.id) return false;
    const { updatedAt: _, review: _review, ...a } = p;
    const { updatedAt: __, review: __review, ...b } = next;
    return JSON.stringify(a) === JSON.stringify(b);
  });
}
