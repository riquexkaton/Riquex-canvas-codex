import fsp from "node:fs/promises";
import path from "node:path";
import { normalizePosix } from "../storage/paths.js";
import { acquireSharedBrowser, resetSharedBrowserIdleTimer } from "./session.js";

/**
 * Captures a crisp screenshot of a local Canvas prototype preview URL for
 * either saving a frame into the Reference Library or running 1-to-1 fidelity checks.
 */
export async function captureLocalPreviewScreenshot(params: {
  url: string;
  outPath: string;
  width?: number;
  height?: number;
  fullPage?: boolean;
}): Promise<{ width: number; height: number; imagePath: string }> {
  const width = Math.max(320, Math.min(1920, params.width ?? 1440));
  const height = Math.max(400, Math.min(1600, params.height ?? 900));
  await fsp.mkdir(path.dirname(params.outPath), { recursive: true });

  const browser = await acquireSharedBrowser();
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 2
  });
  try {
    const page = await context.newPage();
    await page.goto(params.url, { waitUntil: "domcontentloaded", timeout: 20000 });
    await page.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => {});
    await page.evaluate(() => document.fonts?.ready).catch(() => {});
    await page.waitForTimeout(450);

    const dims = await page.evaluate(() => ({
      width: Math.max(document.documentElement.scrollWidth, window.innerWidth),
      height: Math.max(document.documentElement.scrollHeight, window.innerHeight)
    }));

    const fullPage = params.fullPage ?? true;
    const captureHeight = fullPage ? Math.min(dims.height, 12000) : height;

    await page.screenshot({
      path: params.outPath,
      type: "jpeg",
      quality: 90,
      fullPage,
      clip: { x: 0, y: 0, width, height: Math.max(300, captureHeight) }
    });

    resetSharedBrowserIdleTimer();
    return {
      width,
      height: captureHeight,
      imagePath: normalizePosix(params.outPath)
    };
  } finally {
    await context.close().catch(() => {});
  }
}
