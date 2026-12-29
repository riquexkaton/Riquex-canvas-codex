import type { Page } from "playwright-core";
import type { ExtractUrlInput } from "@riquex/shared";

export async function loadSource(page: Page, input: ExtractUrlInput) {
  await page.goto(input.url, {
    waitUntil: "domcontentloaded",
    timeout: 32000
  });

  await page.waitForLoadState("networkidle", { timeout: 6000 }).catch(() => {});
  await page.evaluate(() => document.fonts?.ready).catch(() => {});

  // Wait for Awwwards/WebGL fullscreen preloaders or percentage counters to settle (up to 8s)
  const preloaderDeadline = Date.now() + 8000;
  while (Date.now() < preloaderDeadline) {
    const hasPreloader = await page
      .evaluate(() => {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const els = Array.from(document.querySelectorAll<HTMLElement>("div, section, aside"));
        for (const el of els) {
          const st = getComputedStyle(el);
          if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) < 0.1) {
            continue;
          }
          if (st.position !== "fixed") continue;
          const r = el.getBoundingClientRect();
          const txt = (el.innerText || "").trim();
          const cls = `${el.id} ${typeof el.className === "string" ? el.className : ""}`.toLowerCase();
          if (r.width >= vw * 0.85 && r.height >= vh * 0.85) {
            const looksLikeLoader =
              /preload|loader|loading|splash|intro|curtain|cursor-wait/.test(cls) ||
              st.cursor === "wait" ||
              /^\d{1,3}%?$/.test(txt) ||
              (txt.length === 0 && !el.querySelector("canvas, video, img"));
            if (looksLikeLoader) return true;
          }
          // Small floating numeric counter during WebGL load (e.g. "047" / "92%")
          if (
            r.width < 220 &&
            r.height < 100 &&
            /^\d{2,3}%?$/.test(txt) &&
            Number(txt.replace("%", "")) < 100
          ) {
            return true;
          }
        }
        return false;
      })
      .catch(() => false);
    if (!hasPreloader) break;
    await page.waitForTimeout(350);
  }

  // Progressive scroll across full document (up to 18000px) to trigger lazy-load & IntersectionObserver reveals
  await page.evaluate(async () => {
    const maxScroll = Math.min(document.documentElement.scrollHeight, 18000);
    const step = 620;
    for (let y = 0; y <= maxScroll; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 110));
    }
    // Wait briefly for lazy images to decode
    const imgs = Array.from(document.querySelectorAll("img"));
    await Promise.race([
      Promise.all(
        imgs
          .filter((img) => !img.complete)
          .slice(0, 24)
          .map(
            (img) =>
              new Promise<void>((res) => {
                img.addEventListener("load", () => res(), { once: true });
                img.addEventListener("error", () => res(), { once: true });
              })
          )
      ),
      new Promise((r) => setTimeout(r, 1800))
    ]);
    window.scrollTo(0, 0);
  });

  if (input.waitMs > 0) {
    await page.waitForTimeout(input.waitMs);
  }

  // Dismiss obvious cookie banners/overlays so captures stay clean
  await page.evaluate(() => {
    const overlayPatterns =
      /cookie|consent|gdpr|onetrust|cookiebot|didomi|usercentrics|privacy-banner|intercom|crisp-client|hubspot-messages/i;
    const fixedEls = Array.from(
      document.querySelectorAll<HTMLElement>("div, aside, section, dialog")
    );
    for (const el of fixedEls) {
      const st = getComputedStyle(el);
      if (st.position !== "fixed" && st.position !== "sticky") continue;
      const idClass = `${el.id || ""} ${typeof el.className === "string" ? el.className : ""}`;
      const aria = el.getAttribute("aria-label") || "";
      if (overlayPatterns.test(idClass) || overlayPatterns.test(aria)) {
        const rect = el.getBoundingClientRect();
        if (rect.height > 32 && rect.height < window.innerHeight * 0.75) {
          el.style.setProperty("display", "none", "important");
        }
      }
    }
  });
}
