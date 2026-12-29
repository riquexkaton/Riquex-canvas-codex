export function normalizePosix(p: string): string {
  return p.replace(/\\/g, "/");
}
