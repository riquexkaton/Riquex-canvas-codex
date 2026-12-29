// Stable public surface for the Node runtime, Bun executable and existing callers.
export { detectInstalledBrowser, launchBrowser } from "./browser/launch.js";
export { acquireSharedBrowser, closeCaptureBrowser } from "./browser/session.js";
export { extractUrlSections } from "./browser/extraction/extract.js";
export { inspectLocalPreview } from "./browser/audit/inspect.js";
export { captureLocalPreviewScreenshot } from "./browser/capture.js";
export { workspaceThumbnail } from "./browser/thumbnail.js";
