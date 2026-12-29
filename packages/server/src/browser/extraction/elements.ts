// This factory runs in the remote document. Its functions are passed by
// handle to readSections, with no Node bindings or injected global names.
export function sectionElements() {
  const cleanFontName = (rawFont: string | undefined | null): string => {
    if (!rawFont) return "";
    const primary = rawFont.split(",")[0]?.replace(/["']/g, "").trim() || "";
    if (!primary) return "";
    // Strip bundler hash suffixes (Next.js/Vite/Astro) e.g. "Google Sans Flex-93047ee78d317276" or "__Inter_a1b2c3"
    let cleaned = primary
      .replace(/^__+/, "")
      .replace(/[-_][0-9a-f]{6,}$/i, "")
      .replace(/_Fallback$/i, "")
      .replace(/_/g, " ")
      .trim();
    if (/^(sans-serif|serif|monospace|system-ui|ui-sans-serif|ui-monospace|inherit|initial)$/i.test(cleaned)) {
      return "";
    }
    return cleaned;
  };

  const normalizeRadius = (raw: string | undefined | null): string => {
    if (!raw) return "0px";
    const trimmed = raw.trim();
    const first = trimmed.split(/\s+/)[0] || "0px";
    const num = parseFloat(first);
    if (!Number.isFinite(num) || num <= 0.1) return "0px";
    if (num >= 999) return "9999px";
    return `${Math.round(num * 10) / 10}px`;
  };

  const parseRgb = (raw: string): [number, number, number, number] | null => {
    const m = raw.match(
      /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?/i
    );
    if (!m) return null;
    return [
      Number(m[1]),
      Number(m[2]),
      Number(m[3]),
      m[4] !== undefined ? Number(m[4]) : 1
    ];
  };

  const rgbToHex = (raw: string): string => {
    const p = parseRgb(raw);
    if (!p || p[3] < 0.05) return "";
    const hex = (n: number) =>
      Math.max(0, Math.min(255, Math.round(n)))
        .toString(16)
        .padStart(2, "0");
    return `#${hex(p[0])}${hex(p[1])}${hex(p[2])}`;
  };

  const luminance = (raw: string): number | null => {
    const p = parseRgb(raw);
    if (!p || p[3] < 0.05) return null;
    const lin = (c: number) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * lin(p[0]) + 0.7152 * lin(p[1]) + 0.0722 * lin(p[2]);
  };

  const detectTone = (bgStr: string): "light" | "dark" | "tinted" => {
    const p = parseRgb(bgStr);
    if (!p || p[3] < 0.05) return "light";
    const lum = luminance(bgStr) ?? 1;
    if (lum < 0.22) return "dark";
    const maxC = Math.max(p[0], p[1], p[2]);
    const minC = Math.min(p[0], p[1], p[2]);
    const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
    if (sat > 0.14 && lum < 0.85) return "tinted";
    return "light";
  };

  const effectiveBg = (el: HTMLElement | null): string => {
    let cur: HTMLElement | null = el;
    while (cur) {
      const bg = getComputedStyle(cur).backgroundColor;
      const p = parseRgb(bg);
      if (p && p[3] >= 0.15) return bg;
      cur = cur.parentElement;
    }
    return getComputedStyle(document.body).backgroundColor || "rgb(255, 255, 255)";
  };

  const isSrOnlyOrHiddenNode = (el: HTMLElement): boolean => {
    if (el.hasAttribute("inert") || el.getAttribute("aria-hidden") === "true") return true;
    const cls = typeof el.className === "string" ? el.className : "";
    if (/\b(sr-only|visually-hidden|screen-reader-text)\b/i.test(cls)) return true;
    const st = getComputedStyle(el);
    if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) < 0.05) {
      return true;
    }
    if (st.clip === "rect(0px, 0px, 0px, 0px)" || st.clipPath === "inset(50%)") return true;
    if (/inset\([^)]*100%/.test(st.clipPath || "")) return true;
    const r = el.getBoundingClientRect();
    if (r.width <= 2 || r.height <= 2) return true;
    return false;
  };

  const buildSelector = (el: HTMLElement): string => {
    if (el.id && /^[a-zA-Z][\w-]*$/.test(el.id)) {
      return `#${el.id}`;
    }
    const parts: string[] = [];
    let cur: HTMLElement | null = el;
    let depth = 0;
    while (cur && cur.tagName !== "BODY" && cur.tagName !== "HTML" && depth < 4) {
      const tag = cur.tagName.toLowerCase();
      const parent: HTMLElement | null = cur.parentElement;
      if (!parent) break;
      const sameTagSiblings = Array.from(parent.children).filter(
        (c) => c.tagName === cur!.tagName
      );
      const idx = sameTagSiblings.indexOf(cur) + 1;
      parts.unshift(sameTagSiblings.length > 1 ? `${tag}:nth-of-type(${idx})` : tag);
      cur = parent;
      depth++;
    }
    return parts.join(" > ") || el.tagName.toLowerCase();
  };

  const isVisibleBlock = (el: HTMLElement): boolean => {
    if (isSrOnlyOrHiddenNode(el)) return false;
    const st = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    if (rect.width < 280 || rect.height < 48) return false;
    // Exclude elements completely off-screen horizontally
    if (rect.right <= 10 || rect.left >= window.innerWidth - 10) return false;
    const tag = el.tagName.toLowerCase();
    // Skip closed dialogs or fixed drawers with pointer-events:none
    if (
      (el.getAttribute("role") === "dialog" || el.getAttribute("aria-modal") === "true") &&
      st.pointerEvents === "none"
    ) {
      return false;
    }
    // Skip fullscreen fixed overlays/backdrops (not real content sections)
    if (
      st.position === "fixed" &&
      tag !== "header" &&
      tag !== "nav" &&
      rect.height >= window.innerHeight * 0.72
    ) {
      const textLen = (el.innerText || "").trim().length;
      const hasRealHeading = Array.from(el.querySelectorAll<HTMLElement>("h1, h2")).some(
        (h) => !isSrOnlyOrHiddenNode(h)
      );
      if (!hasRealHeading && textLen < 40 && !el.querySelector("img, video")) {
        return false;
      }
    }
    return true;
  };

  const collectTopLevelBlocks = (customSelector: string): HTMLElement[] => {
    if (customSelector) {
      try {
        const matched = Array.from(
          document.querySelectorAll<HTMLElement>(customSelector)
        ).filter((el) => !isSrOnlyOrHiddenNode(el));
        if (matched.length > 0) return matched;
      } catch {
        // invalid CSS selector -> fall back to auto segmentation
      }
    }

    const result: HTMLElement[] = [];
    const docH = Math.max(document.documentElement.scrollHeight, window.innerHeight);

    const unwrap = (container: HTMLElement, depth: number): void => {
      const children = Array.from(container.children).filter(
        (c): c is HTMLElement => c instanceof HTMLElement && isVisibleBlock(c)
      );
      if (children.length === 0) return;

      if (children.length === 1 && depth < 5) {
        const only = children[0];
        const rect = only.getBoundingClientRect();
        const tag = only.tagName.toLowerCase();
        if (
          rect.height > Math.min(docH * 0.65, 1600) &&
          !["header", "nav", "footer"].includes(tag)
        ) {
          unwrap(only, depth + 1);
          return;
        }
      }

      for (const child of children) {
        const tag = child.tagName.toLowerCase();
        if (["script", "style", "noscript", "template", "svg"].includes(tag)) continue;
        const rect = child.getBoundingClientRect();

        const isGenericWrapper =
          tag === "main" ||
          (tag === "div" &&
            rect.height > 1500 &&
            depth < 4 &&
            child.querySelectorAll(
              ":scope > section, :scope > article, :scope > div, :scope > header, :scope > footer"
            ).length >= 2);

        if (isGenericWrapper) {
          unwrap(child, depth + 1);
        } else {
          result.push(child);
        }
      }
    };

    unwrap(document.body, 0);
    return result;
  };

  const buildStructuralSkeleton = (root: HTMLElement): string => {
    const MAX_LEN = 2600;
    const SKIP_TAGS = new Set(["script", "style", "noscript", "template", "iframe"]);

    const summarizeNode = (node: HTMLElement, depth: number): string => {
      const tag = node.tagName.toLowerCase();
      if (SKIP_TAGS.has(tag) || isSrOnlyOrHiddenNode(node)) return "";
      if (depth > 5) return "";

      if (tag === "svg") {
        const r = node.getBoundingClientRect();
        return `<svg data-size="${Math.round(r.width)}x${Math.round(r.height)}"></svg>`;
      }
      if (tag === "img" || tag === "video" || tag === "canvas") {
        const r = node.getBoundingClientRect();
        const ratio = r.height > 0 ? (r.width / r.height).toFixed(2) : "1.00";
        return `<${tag} data-size="${Math.round(r.width)}x${Math.round(r.height)}" data-ratio="${ratio}" />`;
      }

      const st = getComputedStyle(node);
      const attrs: string[] = [];
      if (node.id && /^[a-zA-Z][\w-]*$/.test(node.id)) attrs.push(`id="${node.id}"`);

      // Preserve compact layout/style signature so faithful reproduction knows exact geometry
      const styleHints: string[] = [];
      if (st.display === "grid") {
        styleHints.push(`grid:${st.gridTemplateColumns}`);
        if (st.gap && st.gap !== "normal") styleHints.push(`gap:${st.gap}`);
      } else if (st.display === "flex") {
        styleHints.push(`flex-${st.flexDirection}`);
        if (st.justifyContent && st.justifyContent !== "normal") {
          styleHints.push(`jc:${st.justifyContent}`);
        }
        if (st.gap && st.gap !== "normal") styleHints.push(`gap:${st.gap}`);
      }
      if (/^h[1-6]$|^p$|^a$|^button$/.test(tag)) {
        const fs = Math.round(parseFloat(st.fontSize) || 0);
        const fw = st.fontWeight;
        const font = cleanFontName(st.fontFamily);
        const col = rgbToHex(st.color);
        const bg = rgbToHex(st.backgroundColor);
        if (fs) styleHints.push(`${fs}px/${fw}`);
        if (font) styleHints.push(font);
        if (col) styleHints.push(`c:${col}`);
        if (bg && (tag === "a" || tag === "button")) styleHints.push(`bg:${bg}`);
      }
      if (styleHints.length > 0) {
        attrs.push(`data-style="${styleHints.join("; ")}"`);
      }

      // Collapse per-character/word animation spans cleanly into leaf text
      const elementChildren = Array.from(node.children).filter(
        (c): c is HTMLElement => c instanceof HTMLElement && !isSrOnlyOrHiddenNode(c)
      );
      const allInlineSpans =
        elementChildren.length > 0 &&
        elementChildren.every((c) => c.tagName === "SPAN") &&
        !node.querySelector("a, button, img, video, h1, h2, h3, p, ul, table");

      const attrStr = attrs.length > 0 ? " " + attrs.join(" ") : "";

      if (elementChildren.length === 0 || allInlineSpans || /^h[1-6]$|^button$/.test(tag)) {
        const txt = (node.innerText || "").replace(/\s+/g, " ").trim().slice(0, 90);
        if (!txt && !node.querySelector("svg, img")) return "";
        return `<${tag}${attrStr}>${txt}</${tag}>`;
      }

      const innerParts: string[] = [];
      for (const ch of elementChildren.slice(0, 12)) {
        const part = summarizeNode(ch, depth + 1);
        if (part) innerParts.push(part);
        if (innerParts.join("").length > MAX_LEN) break;
      }
      if (innerParts.length === 0) return "";
      // Unwrap redundant plain single-child divs without style hints
      if (tag === "div" && attrs.length === 0 && innerParts.length === 1) {
        return innerParts[0];
      }
      return `<${tag}${attrStr}>${innerParts.join("")}</${tag}>`;
    };

    return summarizeNode(root, 0).slice(0, MAX_LEN);
  };

  return {cleanFontName, normalizeRadius, rgbToHex, detectTone, effectiveBg,
    isSrOnlyOrHiddenNode, buildSelector, collectTopLevelBlocks, buildStructuralSkeleton};
}
