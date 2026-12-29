import type { Browser, BrowserContext } from "playwright-core";
import { launchBrowser } from "./launch.js";

let sharedBrowser: Browser | null = null;
let sharedBrowserPromise: Promise<Browser> | null = null;
let sharedBrowserIdleTimer: NodeJS.Timeout | null = null;
const SHARED_BROWSER_IDLE_MS = 3 * 60 * 1000;

export function resetSharedBrowserIdleTimer() {
  if (sharedBrowserIdleTimer) clearTimeout(sharedBrowserIdleTimer);
  sharedBrowserIdleTimer = setTimeout(() => {
    const b = sharedBrowser;
    sharedBrowser = null;
    sharedBrowserPromise = null;
    sharedBrowserIdleTimer = null;
    if (b) void b.close().catch(() => {});
  }, SHARED_BROWSER_IDLE_MS);
  sharedBrowserIdleTimer.unref?.();
}

export async function acquireSharedBrowser(): Promise<Browser> {
  if (sharedBrowser && sharedBrowser.isConnected()) {
    resetSharedBrowserIdleTimer();
    return sharedBrowser;
  }
  if (!sharedBrowserPromise) {
    sharedBrowserPromise = launchBrowser()
      .then((browser) => {
        sharedBrowser = browser;
        browser.on("disconnected", () => {
          if (sharedBrowser === browser) {
            sharedBrowser = null;
            sharedBrowserPromise = null;
          }
        });
        resetSharedBrowserIdleTimer();
        return browser;
      })
      .catch((err) => {
        sharedBrowserPromise = null;
        throw err;
      });
  }
  return sharedBrowserPromise;
}

export async function closeCaptureBrowser() {
  if (sharedBrowserIdleTimer) clearTimeout(sharedBrowserIdleTimer);
  const browser = sharedBrowser;
  sharedBrowser = null;
  sharedBrowserPromise = null;
  await browser?.close();
}

// A manual review may share one browser with several unrelated panels. A
// cancelled capture closes only its own context. Cleanup awaits that same close.
export function closeOnAbort(context: BrowserContext, signal?: AbortSignal) {
  let closing: Promise<void> | undefined;
  const close = () => closing ??= context.close();
  const cancel = () => { void close().catch(() => {}); };
  signal?.addEventListener("abort", cancel, { once: true });
  if (signal?.aborted) cancel();
  return () => {
    signal?.removeEventListener("abort", cancel);
    return close();
  };
}
