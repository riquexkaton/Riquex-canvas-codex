import { acquireSharedBrowser, closeOnAbort, resetSharedBrowserIdleTimer } from "./session.js";
import { layoutReady, waitForFonts, waitForImages } from "./ready.js";

interface ThumbnailOptions {
  staticDocument?: boolean;
  signal?: AbortSignal;
  onTiming?: (timing: {
    contextMs: number; navigationMs: number; readinessMs: number;
    fontsMs: number; captureMs: number; fast: boolean;
  }) => void;
}

export async function workspaceThumbnail(
  url: string, width: number, height: number, fullPage = false, options: ThumbnailOptions = {}
) {
  const {signal} = options;
  signal?.throwIfAborted();
  const start = performance.now();
  const browser = await acquireSharedBrowser();
  const context = await browser.newContext({
    viewport: { width: Math.min(3840, Math.round(width)), height: Math.min(2160, Math.round(height)) },
    deviceScaleFactor: 1
  });
  const close = closeOnAbort(context, signal);
  try {
    signal?.throwIfAborted();
    const page = await context.newPage();
    const viewport = page.viewportSize()!;
    let external = false;
    if (options.staticDocument) page.on("request", request => {
      if (request.url() !== url && !request.url().startsWith("data:")) external = true;
    });
    const opened = performance.now();
    await page.goto(url, {waitUntil: "domcontentloaded", timeout: 10000});
    const navigated = performance.now();
    const fast = !!options.staticDocument && !external && await page.evaluate(layoutReady).catch(() => false) && !external;
    if (!fast) await page.waitForLoadState("networkidle", {timeout: 1200}).catch(() => {});
    const ready = performance.now();
    await waitForFonts(page);
    let fontsMs = performance.now() - ready;
    if (fullPage) {
      // Ask the same bridge that sizes static boards, including its vh overrides.
      // An unavailable bridge must fall back to the real document, never a cropped image.
      viewport.height = await page.evaluate(baseViewportHeight => new Promise<number>((resolve, reject) => {
        const timer = setTimeout(() => reject(Error("No se pudo medir el frame")), 1000);
        window.addEventListener("message", event => {
          const { type, height } = event.data ?? {};
          if (event.source !== window || type !== "rq:content-height" || !Number.isFinite(height)) return;
          clearTimeout(timer);
          resolve(Math.max(320, Math.min(16000, Math.round(height))));
        });
        window.postMessage({ type: "rq:set-full-height", enabled: true, baseViewportHeight }, "*");
      }), height);
      await page.setViewportSize(viewport);
      // Height-dependent styles can request another face after resizing.
      const resized = performance.now();
      await waitForFonts(page);
      fontsMs += performance.now() - resized;
    }
    await waitForImages(page);
    signal?.throwIfAborted();
    const beforeCapture = performance.now();
    const session = await context.newCDPSession(page);
    const shot = await session.send("Page.captureScreenshot", {
      format: "webp", quality: 76, captureBeyondViewport: true,
      clip: { x: 0, y: 0, ...viewport, scale: Math.min(1, 768 / viewport.width, (fullPage ? 1600 : 640) / viewport.height) }
    });
    signal?.throwIfAborted();
    options.onTiming?.({
      contextMs: opened - start, navigationMs: navigated - opened, readinessMs: ready - navigated,
      fontsMs, captureMs: performance.now() - beforeCapture, fast
    });
    return { raw: "data:image/webp;base64," + shot.data, height: viewport.height };
  } finally {
    await close();
    resetSharedBrowserIdleTimer();
  }
}
