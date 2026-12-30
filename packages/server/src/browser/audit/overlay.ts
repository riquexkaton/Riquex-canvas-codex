import type { VisualReviewFinding } from "@riquex/shared";
import type { CDPSession, Page } from "playwright-core";

export interface OverlaySample {
  selector: string;
  text: string;
  color: number[];
  x: number;
  y: number;
  width: number;
  height: number;
}

// Executed in an isolated Chromium world. No frame scripts get access to
// the pixels. Use the native PNG decoder without adding a second renderer.
async function sampleBackdrop(png: string, boxes: OverlaySample[]) {
  const bytes = Uint8Array.from(atob(png), c => c.charCodeAt(0));
  const image = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
  const ctx = new OffscreenCanvas(image.width, image.height).getContext("2d", { willReadFrequently: true });
  if (!ctx) throw Error("Sin contexto de píxeles");
  ctx.drawImage(image, 0, 0);
  image.close();
  const linear = Array.from({ length: 256 }, (_, c) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const luma = (r: number, g: number, b: number) =>
    .2126 * linear[Math.round(r)] + .7152 * linear[Math.round(g)] + .0722 * linear[Math.round(b)] + .05;
  return boxes.map(({ x, y, width, height, color }) => {
    const ink = luma(color[0], color[1], color[2]);
    const { data } = ctx.getImageData(x, y, width, height);
    const values: number[] = [];
    // Ignore the line box margins. A median avoids flagging isolated detail
    // in textured illustrations. This is a warning, not an accessibility score.
    for (let row = Math.ceil(height * .22); row < height * .78; row += Math.ceil(height / 24)) {
      for (let col = Math.ceil(width * .07); col < width * .93; col += Math.ceil(width / 64)) {
        const i = (row * width + col) * 4;
        const back = luma(data[i], data[i + 1], data[i + 2]);
        values.push(Math.max(ink, back) / Math.min(ink, back));
      }
    }
    values.sort((a, b) => a - b);
    return values[Math.floor(values.length / 2)];
  });
}

export async function overlayFindings(page: Page, cdp: CDPSession, samples: OverlaySample[]): Promise<VisualReviewFinding[]> {
  const x = Math.min(...samples.map(s => s.x)), y = Math.min(...samples.map(s => s.y));
  const width = Math.max(...samples.map(s => s.x + s.width)) - x;
  const height = Math.max(...samples.map(s => s.y + s.height)) - y;
  // Playwright removes the temporary paint rule before the visible capture.
  // No selectors from the frame are interpolated. Never save or send this crop.
  const pixels = await page.screenshot({
    type: "png", clip: { x, y, width, height }, fullPage: true, timeout: 3000,
    style: "html body *:not(svg,svg *){-webkit-text-fill-color:transparent!important}"
  });
  const { frameTree } = await cdp.send("Page.getFrameTree");
  const { executionContextId } = await cdp.send("Page.createIsolatedWorld", {
    frameId: frameTree.frame.id, worldName: "riquex-contrast"
  });
  const boxes = samples.map(s => ({ x: s.x - x, y: s.y - y, width: s.width, height: s.height, color: s.color }));
  const { result, exceptionDetails } = await cdp.send("Runtime.callFunctionOn", {
    executionContextId, functionDeclaration: sampleBackdrop.toString(), returnByValue: true, awaitPromise: true,
    arguments: [{ value: pixels.toString("base64") }, { value: boxes }]
  });
  const ratios: number[] = result.value;
  if (exceptionDetails || !Array.isArray(ratios) || ratios.length !== samples.length || !ratios.every(Number.isFinite)) {
    throw Error("No se pudo comprobar el contraste sobre la ilustración");
  }
  return samples.flatMap<VisualReviewFinding>(({ selector, text }, i) => ratios[i] >= 3 ? [] : [{
    severity: "warn", category: "contrast", code: "contrast.image", selector,
    message: `Contraste sobre imagen ≈${ratios[i].toFixed(1)}:1 en "${text}". Revisa el encuadre y la legibilidad en este tamaño.`
  }]).slice(0, 2);
}
