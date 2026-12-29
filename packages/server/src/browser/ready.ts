import type { Page } from "playwright-core";

// For a static offline preview, confirm two successive layouts match. Frozen
// previews can suspend requestAnimationFrame, so a timer always ends the probe.
export function layoutReady(): Promise<boolean> {
  const measure = () => {
    if (document.readyState !== "complete" || document.fonts.status !== "loaded" ||
        document.getAnimations().some(animation => animation.playState === "running")) return;
    const box = document.body.getBoundingClientRect();
    return [box.width, box.height, document.documentElement.scrollWidth,
      document.documentElement.scrollHeight, document.images.length].join("|");
  };
  return new Promise(resolve => {
    const deadline = performance.now() + 240;
    let previous: string | undefined;
    function check() {
      const current = measure();
      if (current && current === previous) return resolve(true);
      if (performance.now() >= deadline) return resolve(false);
      previous = current;
      // requestAnimationFrame is intentionally suspended on frozen boards.
      // Reading the box forces style and layout even in a background tab.
      setTimeout(check, 20);
    }
    check();
  });
}

export async function waitForFonts(page: Page) {
  await page.waitForFunction(async () => {
    await document.fonts.ready;
    if (Array.from(document.fonts).some(face => face.status === "error")) {
      throw Error("No se pudo cargar una fuente de la miniatura");
    }
    return true;
  }, undefined, { timeout: 2000, polling: 40 });
}

// Never cache a blank raster where a visible image should have been drawn.
// Lazy images below a viewport are rechecked after the full-height resize.
export async function waitForImages(page: Page) {
  await page.waitForFunction(async () => {
    const images = Array.from(document.images).filter(img => {
      if (!img.currentSrc && !img.hasAttribute("src") && !img.srcset) return false;
      const box = img.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && box.left < innerWidth && box.right > 0 &&
        box.top < innerHeight && box.bottom > 0 && getComputedStyle(img).visibility !== "hidden";
    });
    if (images.some(img => !img.complete)) return false;
    if (images.some(img => !img.naturalWidth)) throw Error("Imagen de miniatura incompleta");
    await Promise.all(images.map(img => img.decode()));
    return true;
  }, undefined, { timeout: 2000, polling: 40 });
}
