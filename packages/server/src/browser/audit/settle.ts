import type { Page } from "playwright-core";
import type { VisualReviewFinding } from "@riquex/shared";
import type { PreviewOptions } from "./viewports.js";
export type Unverified = VisualReviewFinding & { status: "unverified" };

export function viewportReadiness(page: Page, pending: Unverified[]) {
  // A breakpoint can activate a new face. Wait for layout on both sides of
  // font loading, with a host-side deadline even if a page suspends its rAF.
  const settleViewport = async (viewport: string) => {
    const unverified = (message: string) => pending.push({
      viewport, message, code: "viewport.unverified", severity: "warn", category: "integration", status: "unverified"
    });
    try {
      await page.waitForFunction(async () => {
        const paint = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        await paint();
        // Below-the-fold images can remain pending forever without a scroll.
        // Decode only embedded sources here, never additional remote resources.
        const lazy = Array.from(document.images).filter(img =>
          img.loading === "lazy" && !img.complete && !img.srcset && !img.closest("picture") &&
          img.src.startsWith("data:image/") && img.getClientRects().length
        ).slice(0, 32);
        for (const img of lazy) img.loading = "eager";
        await Promise.allSettled(lazy.map(img => img.decode()));
        for (const img of lazy) img.loading = "lazy";
        await document.fonts.ready;
        await paint();
        return document.fonts.status === "loaded";
      }, undefined, { timeout: 2200, polling: 50 });
      const failed = await page.evaluate(() => Array.from(document.fonts)
        .filter(face => face.status === "error").map(face => face.family));
      if (failed.length) unverified("No se pudieron cargar las fuentes " + [...new Set(failed)].join(", ").slice(0, 90));
      // A staggered entrance may temporarily put controls outside an
      // overflow clip. Let it finish before measuring the actual layout.
      // Never advance the timeline or wait for loops and scroll scrubbing.
      await page.waitForFunction(() => {
        type Tween = {
          isActive(): boolean; totalDuration(): number; repeat(): number; targets(): unknown[];
          scrollTrigger?: unknown; parent?: { scrollTrigger?: unknown };
        };
        type Timeline = { getChildren(nested: boolean, tweens: boolean, timelines: boolean): Tween[] };
        const timeline = (window as Window & { gsap?: { globalTimeline?: Timeline } }).gsap?.globalTimeline;
        if (typeof timeline?.getChildren !== "function") return true;
        const controls = "button,a[href],input,select,textarea,[role=button]";
        return !timeline.getChildren(true, true, false).slice(0, 100).some(tween =>
          !tween.scrollTrigger && !tween.parent?.scrollTrigger && tween.repeat() >= 0 &&
          tween.totalDuration() <= 2.5 && tween.isActive() && tween.targets().slice(0, 60).some(el =>
            el instanceof Element && el.getClientRects().length && (el.matches(controls) || el.querySelector(controls))));
      }, undefined, { timeout: 2700, polling: 60 }).catch(() =>
        unverified("No se pudo confirmar la posición final de los controles animados."));
      return true;
    } catch {
      unverified("No se pudo confirmar que las fuentes y la vista terminaran de renderizarse.");
      return false;
    }
  };
  return settleViewport;
}

export async function triggerReveals(page: Page, params: PreviewOptions) {
  // Quick scroll pass ONLY if the page has opacity:0 reveal blocks
  const needsScrollTrigger = !params.isCancelled?.() && await page
    .evaluate(() => {
      if (document.documentElement.scrollHeight <= window.innerHeight + 80) return false;
      const els = document.querySelectorAll<HTMLElement>("section, article, main > div");
      for (const el of Array.from(els).slice(0, 30)) {
        if (Number(getComputedStyle(el).opacity) < 0.05) return true;
      }
      return false;
    })
    .catch(() => false);

  if (needsScrollTrigger) {
    await page.evaluate(async () => {
      const maxY = Math.min(document.documentElement.scrollHeight, 9600);
      for (let y = 0; y <= maxY; y += 720) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 40));
      }
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(90);
  }
}
