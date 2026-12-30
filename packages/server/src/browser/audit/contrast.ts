import type { VisualReviewFinding } from "@riquex/shared";
import type { OverlaySample } from "./overlay.js";

interface ContrastInput {
  findings: VisualReviewFinding[];
  texts: Map<HTMLElement, string>;
  entering: Map<Element, number>;
  describeEl: (el: Element) => string;
  opacityOwner: (el: HTMLElement) => HTMLElement | undefined;
}

// This factory executes in the page and returns a callable JSHandle. The
// viewport-specific maps stay in Chromium and never cross the protocol.
export function contrastProbe() {
  return ({findings, texts, entering, describeEl, opacityOwner}: ContrastInput) => {

    // WCAG AA text contrast check with real alpha compositing (top 2 worst offenders)
    type RGBA = [number, number, number, number];
    const colors = new Map<string, RGBA>();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const parseRgba = (color: string): RGBA | null => {
      const cached = colors.get(color);
      if (cached) return cached;
      const m = color.match(
        /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[\s,/]+([\d.]+))?\s*\)/i
      );
      let rgba: RGBA;
      if (m) {
        rgba = [Number(m[1]), Number(m[2]), Number(m[3]), m[4] !== undefined ? Number(m[4]) : 1];
      } else {
        // CSSOM preserves OKLCH, Lab and color(). Ask Chromium for sRGB.
        if (!ctx || !CSS.supports("color", color)) return null;
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
        rgba = [r, g, b, a / 255];
      }
      colors.set(color, rgba);
      return rgba;
    };
    const relLum = (r: number, g: number, b: number): number => {
      const toLin = (v: number) => {
        const s = v / 255;
        return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
    };
    const contrastRatio = (c1: RGBA, c2: RGBA): number => {
      const l1 = relLum(c1[0], c1[1], c1[2]);
      const l2 = relLum(c2[0], c2[1], c2[2]);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    const over = (fg: RGBA, bg: RGBA, opacity = 1): RGBA => {
      const back = bg[3] * (1 - fg[3]);
      const alpha = fg[3] + back;
      if (!alpha) return [0, 0, 0, 0];
      const channel = (i: number) => (fg[i] * fg[3] + bg[i] * back) / alpha;
      return [channel(0), channel(1), channel(2), alpha * opacity];
    };
    const textContrast = (el: HTMLElement, color: RGBA, restore?: HTMLElement): number | null => {
      let ink = color;
      let paper: RGBA = [0, 0, 0, 0];
      for (let cur: HTMLElement | null = el; cur; cur = cur.parentElement) {
        const st = getComputedStyle(cur);
        if (st.display === "contents") continue;
        const opacity = cur === restore ? 1 : entering.get(cur) ?? Number(st.opacity);
        if (!opacity || st.mixBlendMode !== "normal" || st.filter !== "none") return null;
        if (paper[3] < 1 && st.backgroundImage !== "none") return null;
        const bg = parseRgba(st.backgroundColor);
        if (!bg) return null;
        // Opacity applies to the group, including its background.
        ink = over(ink, bg, opacity);
        paper = over(paper, bg, opacity);
      }
      const white: RGBA = [255, 255, 255, 1];
      return contrastRatio(over(ink, white), over(paper, white));
    };

    // A foreground label and an absolutely positioned illustration are
    // siblings. Walking the label's CSS ancestors sees only the fallback
    // color underneath the illustration, which can be completely different.
    const art = Array.from(document.querySelectorAll("img,svg")).slice(0, 100).flatMap(node => {
      const rect = node.getBoundingClientRect();
      if (rect.width < 80 || rect.height < 48 || !node.parentElement ||
          getComputedStyle(node).position !== "absolute" || !node.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return [];
      return [{ owner: node.parentElement, rect }];
    });
    const overlays: OverlaySample[] = [];
    const range = document.createRange();
    const lowContrast: Array<{ ratio: number; el: HTMLElement; text: string; min: number }> = [];
    for (const [el, text] of texts) {
      if (text.length < 2 || el.closest(":disabled,[aria-disabled=true]")) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) continue;
      const st = getComputedStyle(el);
      const fg = parseRgba(st.webkitTextFillColor || st.color);
      if (!fg || !fg[3]) continue;
      if (art.length && overlays.length < 16 && el.childNodes.length === 1 && el.firstChild?.nodeType === Node.TEXT_NODE &&
          fg[3] === 1 && st.textShadow === "none" && !parseFloat(st.webkitTextStrokeWidth) && st.opacity === "1" &&
          st.mixBlendMode === "normal" && st.filter === "none" && !entering.has(el)) {
        range.selectNodeContents(el);
        const box = range.getBoundingClientRect();
        const x = Math.ceil(box.left + scrollX), y = Math.ceil(box.top + scrollY);
        const width = Math.floor(box.width), height = Math.floor(box.height);
        const spanX = Math.max(x + width, ...overlays.map(o => o.x + o.width)) - Math.min(x, ...overlays.map(o => o.x));
        const spanY = Math.max(y + height, ...overlays.map(o => o.y + o.height)) - Math.min(y, ...overlays.map(o => o.y));
        if (width >= 8 && height >= 8 && width <= 800 && height <= 160 && x >= 0 && x + width <= innerWidth &&
            spanX * spanY <= 2_000_000 &&
            y >= 0 && y + height <= 6000 && range.getClientRects().length === 1 &&
            art.some(({owner, rect}) => owner.contains(el) && rect.left <= box.left && rect.right >= box.right &&
              rect.top <= box.top && rect.bottom >= box.bottom)) {
          overlays.push({ selector: describeEl(el), text: text.slice(0, 32), color: fg.slice(0, 3), x, y, width, height });
          continue;
        }
      }
      if (text.length < 3) continue;
      const ratio = textContrast(el, fg);
      if (ratio === null) continue;
      const fontSize = parseFloat(st.fontSize) || 14;
      const fontWeight = parseInt(st.fontWeight, 10) || 400;
      const isLarge = fontSize >= 24 || (fontSize >= 18.66 && fontWeight >= 700);
      const minRatio = isLarge ? 3.0 : 4.5;
      if (ratio < minRatio) {
        lowContrast.push({
          ratio,
          el,
          text: text.slice(0, 32),
          min: minRatio
        });
      }
    }
    lowContrast.sort((a, b) => a.ratio - b.ratio);
    for (const item of lowContrast.slice(0, 2)) {
      const style = getComputedStyle(item.el);
      const canRecolor = !style.webkitTextFillColor || style.webkitTextFillColor === style.color;
      const black = canRecolor ? textContrast(item.el, [0, 0, 0, 1]) ?? 0 : 0;
      const white = canRecolor ? textContrast(item.el, [255, 255, 255, 1]) ?? 0 : 0;
      const owner = Math.max(black, white) < item.min ? opacityOwner(item.el) : undefined;
      const ink = owner && parseRgba(style.webkitTextFillColor || style.color);
      findings.push({
        severity: "warn",
        category: "contrast", code: "contrast.low",
        selector: describeEl(item.el),
        opacityTarget: owner && ink && (textContrast(item.el, ink, owner) ?? 0) >= item.min ? describeEl(owner) : undefined,
        suggestedColor: Math.max(black, white) < item.min ? undefined : black >= white ? "#000" : "#fff",
        message: `Contraste bajo (${Math.floor(item.ratio * 100) / 100}:1, mín ${item.min}:1) en "${item.text}"`
      });
    }
    return overlays;
  };
}
