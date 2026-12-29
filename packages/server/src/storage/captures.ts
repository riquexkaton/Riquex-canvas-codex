import fsp from "node:fs/promises";
import path from "node:path";

export async function pruneOldReviewCaptures(dir: string, keep = 24): Promise<void> {
  try {
    const names = (await fsp.readdir(dir)).filter((n) => /^review-.*\.(jpg|webp)$/i.test(n));
    if (names.length <= keep) return;
    const stats = await Promise.all(
      names.map(async (name) => {
        const full = path.join(dir, name);
        const st = await fsp.stat(full).catch(() => null);
        return { full, mtime: st?.mtimeMs ?? 0 };
      })
    );
    stats.sort((a, b) => b.mtime - a.mtime);
    for (const stale of stats.slice(keep)) {
      await fsp.unlink(stale.full).catch(() => {});
    }
  } catch {
    // ignore cleanup errors
  }
}
