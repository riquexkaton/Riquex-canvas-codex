import type { sectionElements } from "./elements.js";
import type { sectionClassifier } from "./classify.js";
import type { ReferenceCategory, ReferenceSectionMetrics, ReferenceTone, PageDesignTokens } from "@riquex/shared";

interface RawExtractedSection {
  tag: string;
  selector: string;
  bbox: { x: number; y: number; width: number; height: number };
  headingText: string;
  textSnippet: string;
  cleanHtmlPreview: string;
  skeletonHtml: string;
  suggestedCategory: ReferenceCategory;
  suggestedTitle: string;
  sectionTone: ReferenceTone;
  metrics: ReferenceSectionMetrics;
}

export interface RawPagePayload {
  pageTitle: string;
  pageDescription: string;
  docWidth: number;
  docHeight: number;
  fontFamilies: string[];
  googleFontsUrls: string[];
  paletteSummary: {
    bg: string;
    text: string;
    tone: ReferenceTone;
  };
  designTokens: PageDesignTokens;
  sections: RawExtractedSection[];
}

// Serialized by Playwright. Methods have access to this document only.
export function readSections({maxSections, customSelector, tools, classifySection}: {
  tools: ReturnType<typeof sectionElements>;
  classifySection: ReturnType<typeof sectionClassifier>;
  maxSections: number;
  customSelector: string;
}): RawPagePayload {
  const {cleanFontName, normalizeRadius, rgbToHex, detectTone, effectiveBg,
    isSrOnlyOrHiddenNode, buildSelector, collectTopLevelBlocks, buildStructuralSkeleton} = tools;

  const googleFontsUrls = Array.from(
    document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"], link[href*="fonts.googleapis.com"]')
  )
    .map((l) => l.href)
    .filter((href) => /fonts\.googleapis\.com\/css/i.test(href));

  const blocks = collectTopLevelBlocks(customSelector);
  const scrollX = window.scrollX;
  const scrollY = window.scrollY;

  const normalized = blocks
    .map((el) => {
      const r = el.getBoundingClientRect();
      return {
        el,
        x: Math.max(0, Math.round(r.left + scrollX)),
        y: Math.max(0, Math.round(r.top + scrollY)),
        width: Math.round(r.width),
        height: Math.round(r.height)
      };
    })
    .filter((b) => b.width >= 280 && b.height >= 48 && b.y < 22000)
    .sort((a, b) => a.y - b.y);

  const deduped: typeof normalized = [];
  for (const item of normalized) {
    const overlapsExisting = deduped.some(
      (prev) =>
        item.y >= prev.y - 8 &&
        item.y + item.height <= prev.y + prev.height + 8 &&
        Math.abs(item.x - prev.x) < 40
    );
    if (!overlapsExisting) deduped.push(item);
    if (deduped.length >= maxSections) break;
  }

  const pageFontSet = new Set<string>();
  const scaleBuckets: {
    display: number;
    h1: string;
    h2: string;
    h3: string;
    body: string;
    mono: string;
  } = { display: 0, h1: "", h2: "", h3: "", body: "", mono: "" };

  const paletteAcc = {
    surface: "",
    muted: "",
    accent: "",
    border: "",
    btnRadius: "0px",
    cardRadius: "0px",
    maxWidth: "1440px"
  };

  const sections: RawExtractedSection[] = deduped.map((item, idx) => {
    const el = item.el;
    const st = getComputedStyle(el);
    const bgRaw = effectiveBg(el);
    const sectionTone = detectTone(bgRaw);

    // Find largest VISIBLE heading (never .sr-only)
    const visibleHeadings = Array.from(
      el.querySelectorAll<HTMLElement>("h1, h2, h3, [class*='title'], [class*='display']")
    ).filter((n) => !isSrOnlyOrHiddenNode(n) && (n.innerText || "").trim().length > 0);
    visibleHeadings.sort(
      (a, b) =>
        (parseFloat(getComputedStyle(b).fontSize) || 0) -
        (parseFloat(getComputedStyle(a).fontSize) || 0)
    );
    const hEl = visibleHeadings[0] ?? null;

    // Find visible body paragraph (never .sr-only)
    const visibleParagraphs = Array.from(el.querySelectorAll<HTMLElement>("p")).filter(
      (n) => !isSrOnlyOrHiddenNode(n) && (n.innerText || "").trim().length > 10
    );
    const pEl = visibleParagraphs[0] ?? null;

    // Detect eyebrow / mono label
    const monoCandidate =
      Array.from(el.querySelectorAll<HTMLElement>("span, p, small, h2, h3, h4, div")).find(
        (n) => {
          if (isSrOnlyOrHiddenNode(n) || n === hEl) return false;
          const ns = getComputedStyle(n);
          const fs = parseFloat(ns.fontSize) || 16;
          const txt = (n.innerText || "").trim();
          return (
            txt.length >= 2 &&
            txt.length <= 42 &&
            fs <= 15 &&
            (/mono/i.test(ns.fontFamily) || ns.textTransform === "uppercase")
          );
        }
      ) ?? null;

    const btnEl =
      Array.from(
        el.querySelectorAll<HTMLElement>("a[class*='btn'], a[class*='button'], a[class*='cta'], button")
      ).find((n) => !isSrOnlyOrHiddenNode(n)) ?? null;

    const borderEl =
      Array.from(el.querySelectorAll<HTMLElement>("*")).find((n) => {
        if (isSrOnlyOrHiddenNode(n)) return false;
        const ns = getComputedStyle(n);
        const bw = parseFloat(ns.borderTopWidth) || parseFloat(ns.borderBottomWidth) || 0;
        return bw >= 0.5 && bw <= 2 && rgbToHex(ns.borderTopColor || ns.borderBottomColor);
      }) ?? null;

    const hSt = hEl ? getComputedStyle(hEl) : null;
    const pSt = pEl ? getComputedStyle(pEl) : null;
    const monoSt = monoCandidate ? getComputedStyle(monoCandidate) : null;
    const btnSt = btnEl ? getComputedStyle(btnEl) : null;
    const borderSt = borderEl ? getComputedStyle(borderEl) : null;

    const fonts = new Set<string>();
    for (const rawF of [hSt?.fontFamily, pSt?.fontFamily, monoSt?.fontFamily, st.fontFamily]) {
      const cleaned = cleanFontName(rawF);
      if (cleaned) {
        fonts.add(cleaned);
        pageFontSet.add(cleaned);
      }
    }

    // Track global type scale
    if (hEl && hSt) {
      const hPx = Math.round(parseFloat(hSt.fontSize) || 0);
      const sig = `${hPx}px / ${hSt.fontWeight} (${cleanFontName(hSt.fontFamily) || "sans"})`;
      if (hPx > scaleBuckets.display) scaleBuckets.display = hPx;
      if (hEl.tagName === "H1" && !scaleBuckets.h1) scaleBuckets.h1 = sig;
      if (hEl.tagName === "H2" && !scaleBuckets.h2) scaleBuckets.h2 = sig;
      if (hEl.tagName === "H3" && !scaleBuckets.h3) scaleBuckets.h3 = sig;
    }
    if (pSt && !scaleBuckets.body) {
      const pPx = Math.round(parseFloat(pSt.fontSize) || 0);
      if (pPx >= 12 && pPx <= 24) {
        scaleBuckets.body = `${pPx}px / ${pSt.fontWeight} (${cleanFontName(pSt.fontFamily) || "sans"})`;
      }
    }
    if (monoSt && !scaleBuckets.mono) {
      const mPx = Math.round(parseFloat(monoSt.fontSize) || 0);
      scaleBuckets.mono = `${mPx}px (${cleanFontName(monoSt.fontFamily) || "mono"})`;
    }

    // Detect inner container grid/flex layout
    const innerGrid =
      st.display.includes("grid") || st.display.includes("flex")
        ? el
        : el.querySelector<HTMLElement>(":scope > div, [class*='grid'], [class*='flex']");
    const innerSt = innerGrid ? getComputedStyle(innerGrid) : st;
    const layoutType: "grid" | "flex" | "block" = innerSt.display.includes("grid")
      ? "grid"
      : innerSt.display.includes("flex")
        ? "flex"
        : "block";

    const headingText = (hEl?.innerText || "").replace(/\s+/g, " ").trim().slice(0, 120);
    const textSnippet = (el.innerText || "").replace(/\s+/g, " ").trim().slice(0, 260);
    const classified = classifySection(
      el,
      idx,
      deduped.length,
      item.y,
      item.height,
      headingText,
      textSnippet,
      layoutType
    );

    const padTop = Math.round(parseFloat(st.paddingTop) || 0);
    const padBottom = Math.round(parseFloat(st.paddingBottom) || 0);
    const padLeft = Math.round(parseFloat(st.paddingLeft) || 0);
    const padRight = Math.round(parseFloat(st.paddingRight) || 0);
    const padX = Math.round((padLeft + padRight) / 2);

    const bgHex = rgbToHex(bgRaw);
    const textHex = rgbToHex(hSt?.color || pSt?.color || st.color);
    const mutedHex = rgbToHex(monoSt?.color || pSt?.color || "");
    const accentHex = btnSt ? rgbToHex(btnSt.backgroundColor) : "";
    const borderHex = borderSt
      ? rgbToHex(borderSt.borderTopColor || borderSt.borderBottomColor)
      : "";
    const bgGradient =
      st.backgroundImage && st.backgroundImage !== "none" && /gradient/i.test(st.backgroundImage)
        ? st.backgroundImage.slice(0, 180)
        : "";
    const radius = normalizeRadius(btnSt?.borderRadius || st.borderRadius);
    const maxW =
      innerSt.maxWidth !== "none"
        ? innerSt.maxWidth
        : st.maxWidth !== "none"
          ? st.maxWidth
          : `${item.width}px`;

    if (!paletteAcc.accent && accentHex && accentHex !== bgHex) paletteAcc.accent = accentHex;
    if (!paletteAcc.muted && mutedHex && mutedHex !== textHex) paletteAcc.muted = mutedHex;
    if (!paletteAcc.border && borderHex) paletteAcc.border = borderHex;
    if (!paletteAcc.surface && bgHex && bgHex !== rgbToHex(effectiveBg(document.body))) {
      paletteAcc.surface = bgHex;
    }
    if (btnSt && paletteAcc.btnRadius === "0px") {
      paletteAcc.btnRadius = normalizeRadius(btnSt.borderRadius);
    }
    if (innerSt.borderRadius && paletteAcc.cardRadius === "0px") {
      paletteAcc.cardRadius = normalizeRadius(innerSt.borderRadius);
    }
    if (maxW && maxW !== `${item.width}px` && paletteAcc.maxWidth === "1440px") {
      paletteAcc.maxWidth = maxW;
    }

    const skeletonHtml = buildStructuralSkeleton(el);

    return {
      tag: el.tagName.toLowerCase(),
      selector: buildSelector(el),
      bbox: { x: item.x, y: item.y, width: item.width, height: item.height },
      headingText,
      textSnippet,
      cleanHtmlPreview: skeletonHtml.slice(0, 1100),
      skeletonHtml,
      suggestedCategory: classified.category,
      suggestedTitle: classified.title,
      sectionTone,
      metrics: {
        width: item.width,
        height: item.height,
        paddingY: Math.round((padTop + padBottom) / 2),
        paddingTop: padTop,
        paddingBottom: padBottom,
        paddingX: padX,
        maxWidth: maxW,
        layoutType,
        gridColumns: layoutType === "grid" ? innerSt.gridTemplateColumns : "",
        gap: innerSt.gap && innerSt.gap !== "normal" ? innerSt.gap : "",
        fontFamilies: Array.from(fonts),
        googleFontsUrls,
        headingPx: hSt ? Math.round(parseFloat(hSt.fontSize)) : null,
        headingWeight: hSt?.fontWeight || "",
        headingLineHeight: hSt?.lineHeight || "",
        headingLetterSpacing:
          hSt?.letterSpacing && hSt.letterSpacing !== "normal" ? hSt.letterSpacing : "",
        bodyPx: pSt ? Math.round(parseFloat(pSt.fontSize)) : null,
        eyebrowFont: cleanFontName(monoSt?.fontFamily),
        eyebrowPx: monoSt ? Math.round(parseFloat(monoSt.fontSize)) : null,
        buttonFont: cleanFontName(btnSt?.fontFamily),
        buttonPx: btnSt ? Math.round(parseFloat(btnSt.fontSize)) : null,
        borderRadius: radius,
        backgroundColor: bgHex,
        backgroundGradient: bgGradient,
        textColor: textHex,
        mutedTextColor: mutedHex !== textHex ? mutedHex : "",
        accentColor: accentHex,
        borderColor: borderHex,
        boxShadow:
          btnSt?.boxShadow && btnSt.boxShadow !== "none"
            ? btnSt.boxShadow.slice(0, 120)
            : st.boxShadow && st.boxShadow !== "none"
              ? st.boxShadow.slice(0, 120)
              : "",
        sectionTone,
        hasMedia: Boolean(el.querySelector("img, video, picture, canvas")),
        hasInteractive: Boolean(
          el.querySelector("button, input, select, [role='tab'], details")
        ),
        truncated: item.height > 2400
      }
    };
  });

  const bodyBg = effectiveBg(document.body);
  const bodyText = getComputedStyle(document.body).color;
  const metaDesc =
    document.querySelector('meta[name="description"]')?.getAttribute("content") || "";
  const docWidth = Math.max(document.documentElement.scrollWidth, window.innerWidth);
  const docHeight = Math.max(document.documentElement.scrollHeight, window.innerHeight);

  const designTokens: PageDesignTokens = {
    googleFontsUrls,
    fontFamilies: Array.from(pageFontSet),
    typeScale: {
      display: scaleBuckets.display ? `${scaleBuckets.display}px` : "",
      h1: scaleBuckets.h1,
      h2: scaleBuckets.h2,
      h3: scaleBuckets.h3,
      body: scaleBuckets.body,
      mono: scaleBuckets.mono
    },
    palette: {
      bg: rgbToHex(bodyBg),
      surface: paletteAcc.surface,
      text: rgbToHex(bodyText),
      muted: paletteAcc.muted,
      accent: paletteAcc.accent,
      border: paletteAcc.border
    },
    radii: {
      button: paletteAcc.btnRadius,
      card: paletteAcc.cardRadius
    },
    maxWidth: paletteAcc.maxWidth,
    sectionCount: sections.length,
    sectionsOutline: sections.map((s, i) => ({
      sectionId: `sec-${String(i + 1).padStart(2, "0")}`,
      index: i,
      category: s.suggestedCategory,
      title: s.suggestedTitle,
      tone: s.sectionTone,
      height: s.bbox.height,
      layoutType: s.metrics.layoutType,
      headingText: s.headingText,
      imageFileName: `sec-${String(i + 1).padStart(2, "0")}-desktop.jpg`
    }))
  };

  return {
    pageTitle: document.title || "",
    pageDescription: metaDesc.trim().slice(0, 240),
    docWidth,
    docHeight,
    fontFamilies: Array.from(pageFontSet),
    googleFontsUrls,
    paletteSummary: {
      bg: rgbToHex(bodyBg),
      text: rgbToHex(bodyText),
      tone: detectTone(bodyBg)
    },
    designTokens,
    sections
  };
}
