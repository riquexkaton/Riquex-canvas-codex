import fsp from "node:fs/promises";
import path from "node:path";
import type { Page, CDPSession } from "playwright-core";
import type { VisualReviewReport } from "@riquex/shared";
import { normalizePosix } from "../../storage/paths.js";
import type { PreviewOptions } from "./viewports.js";

export function createBandCapture(page: Page, cdp: CDPSession, params: PreviewOptions, screenshots: VisualReviewReport["screenshots"]) {
  const auto = params.automatic;
  const stamp = Date.now();
  const captureBand = async (
    vp: { id: string; label: string; width: number; height: number },
    yStart: number,
    capH: number,
    suffix = "",
    labelSuffix = ""
  ) => {
    // Cap capture width at 1024px via Chromium compositor scale (~36% fewer vision tokens, crisp UI text)
    let x = 0, width = vp.width;
    let region: string | undefined;
    if (auto?.region) {
      const rect = await page.evaluate(selector => {
        const r = document.querySelector(selector)?.getBoundingClientRect();
        return r && { left:r.left, top:r.top + scrollY, right:r.right, bottom:r.bottom + scrollY };
      }, auto.region).catch(() => null);
      if (rect && rect.right > rect.left && rect.right > 0 && rect.left < width && rect.bottom > rect.top) {
        region=auto.region;
        x = Math.max(0, Math.floor(rect.left)-40);
        width = Math.min(width, Math.ceil(rect.right)+40)-x;
        yStart = Math.max(0, Math.floor(rect.top)-40);
        capH = Math.max(1, Math.ceil(rect.bottom)+40-yStart);
      }
    }
    // A long page scaled to a single thumbnail makes even a large title illegible.
    if (auto) capH = Math.min(capH, Math.round(Math.max(auto.width, width)*1.5));
    const cdpScale = Math.min(1,(auto?.width ?? 1024)/width,auto ? auto.width*1.5/capH : 1);
    const outPath = path.join(
      params.outDir,
      `review-${params.filePrefix}-${stamp}-${vp.id}${suffix}.${auto ? "webp" : "jpg"}`
    );
    const shotData = await cdp.send("Page.captureScreenshot", {
      format: auto ? "webp" : "jpeg",
      quality: vp.width >= 2560 ? 70 : 74,
      captureBeyondViewport: true,
      fromSurface: true,
      clip: {
        x,
        y: yStart,
        width,
        height: capH,
        scale: cdpScale
      }
    });
    await fsp.writeFile(outPath, Buffer.from(shotData.data, "base64"));
    screenshots.push({
      label: `${vp.label}${labelSuffix}`,
      region,
      viewport: vp.id,
      path: normalizePosix(outPath),
      yStart,
      yEnd: yStart + capH
    });
  };
  return captureBand;
}
