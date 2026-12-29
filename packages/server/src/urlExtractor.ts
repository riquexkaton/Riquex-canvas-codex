import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import type { Browser } from "playwright-core";
import type {
  ExtractedSectionCandidate,
  ExtractUrlInput,
  PageDesignTokens,
  ReferenceCategory,
  ReferenceSectionMetrics,
  ReferenceTone,
  UrlExtractionResult,
  VisualReviewFinding,
  VisualReviewReport
} from "@riquex/shared";

function normalizePosix(p: string): string {
  return p.replace(/\\/g, "/");
}

function slugifyHostname(url: string): string {
  try {
    const u = new URL(url);
    return u.hostname
      .replace(/^www\./i, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 36);
  } catch {
    return "site";
  }
}

function isPrivateOrLocalHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    h === "localhost" ||
    h === "127.0.0.1" ||
    h === "::1" ||
    h === "0.0.0.0" ||
    h.endsWith(".local")
  ) {
    return true;
  }
  if (/^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) return true;
  const m172 = h.match(/^172\.(\d+)\./);
  if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) return true;
  return false;
}

export function detectInstalledBrowser(): { executablePath?: string; channel?: "chrome" | "msedge" } {
  const envPath = process.env.RIQUEX_BROWSER_PATH || process.env.CHROME_PATH;
  if (envPath && fs.existsSync(envPath)) {
    return { executablePath: envPath };
  }

  const platform = process.platform;
  const candidates: string[] = [];

  if (platform === "win32") {
    const pf = process.env.ProgramFiles || "C:\\Program Files";
    const pf86 = process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
    const local = process.env.LocalAppData || "";
    candidates.push(
      path.join(pf, "Google", "Chrome", "Application", "chrome.exe"),
      path.join(pf86, "Google", "Chrome", "Application", "chrome.exe"),
      ...(local ? [path.join(local, "Google", "Chrome", "Application", "chrome.exe")] : []),
      path.join(pf, "Microsoft", "Edge", "Application", "msedge.exe"),
      path.join(pf86, "Microsoft", "Edge", "Application", "msedge.exe"),
      ...(local ? [path.join(local, "Microsoft", "Edge", "Application", "msedge.exe")] : []),
      path.join(pf, "BraveSoftware", "Brave-Browser", "Application", "brave.exe"),
      ...(local ? [path.join(local, "BraveSoftware", "Brave-Browser", "Application", "brave.exe")] : [])
    );
  } else if (platform === "darwin") {
    candidates.push(
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
      "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
      "/Applications/Arc.app/Contents/MacOS/Arc",
      "/Applications/Chromium.app/Contents/MacOS/Chromium"
    );
  } else {
    candidates.push(
      "/usr/bin/google-chrome",
      "/usr/bin/google-chrome-stable",
      "/usr/bin/chromium",
      "/usr/bin/chromium-browser",
      "/usr/bin/brave-browser",
      "/usr/bin/microsoft-edge"
    );
  }

  for (const c of candidates) {
    if (c && fs.existsSync(c)) {
      return { executablePath: c };
    }
  }

  return { channel: "chrome" };
}

export async function launchBrowser(): Promise<Browser> {
  let chromium: (typeof import("playwright-core"))["chromium"];
  try {
    ({ chromium } = await import("playwright-core"));
  } catch {
    throw new Error(
      "La extracción de URLs y revisión visual requieren 'playwright-core'. Reinstala las dependencias de Riquex Canvas para Codex."
    );
  }

  const launchTarget = detectInstalledBrowser();
  const baseArgs = [
    "--disable-blink-features=AutomationControlled",
    "--no-sandbox",
    "--disable-dev-shm-usage"
  ];

  try {
    return await chromium.launch({
      headless: true,
      ...launchTarget,
      args: baseArgs
    });
  } catch (err) {
    if (launchTarget.channel === "chrome") {
      try {
        return await chromium.launch({
          headless: true,
          channel: "msedge",
          args: baseArgs
        });
      } catch {
        throw new Error(
          "No se encontró Google Chrome, Microsoft Edge, Brave ni Chromium instalado. Instala uno o define RIQUEX_BROWSER_PATH."
        );
      }
    }
    throw err;
  }
}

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

interface RawPagePayload {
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

export async function extractUrlSections(
  input: ExtractUrlInput,
  stagingRootDir: string,
  options?: { allowLocalhost?: boolean }
): Promise<UrlExtractionResult> {
  const parsedUrl = new URL(input.url);
  if (!/^https?:$/i.test(parsedUrl.protocol)) {
    throw new Error("Solo se admiten URLs http:// o https://");
  }
  if (!options?.allowLocalhost && isPrivateOrLocalHostname(parsedUrl.hostname)) {
    throw new Error("No se pueden extraer direcciones locales o privadas desde una URL externa.");
  }

  const hostSlug = slugifyHostname(input.url);
  const extractionId = `${hostSlug}-${crypto.randomBytes(3).toString("hex")}`;
  const stagingDir = path.join(stagingRootDir, extractionId);
  await fsp.mkdir(stagingDir, { recursive: true });

  const browser = await launchBrowser();
  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 2,
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    });
    const page = await context.newPage();

    await page.goto(input.url, {
      waitUntil: "domcontentloaded",
      timeout: 32000
    });

    await page.waitForLoadState("networkidle", { timeout: 6000 }).catch(() => {});
    await page.evaluate(() => document.fonts?.ready).catch(() => {});

    // Wait for Awwwards/WebGL fullscreen preloaders or percentage counters to settle (up to 8s)
    const preloaderDeadline = Date.now() + 8000;
    while (Date.now() < preloaderDeadline) {
      const hasPreloader = await page
        .evaluate(() => {
          const vw = window.innerWidth;
          const vh = window.innerHeight;
          const els = Array.from(document.querySelectorAll<HTMLElement>("div, section, aside"));
          for (const el of els) {
            const st = getComputedStyle(el);
            if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) < 0.1) {
              continue;
            }
            if (st.position !== "fixed") continue;
            const r = el.getBoundingClientRect();
            const txt = (el.innerText || "").trim();
            const cls = `${el.id} ${typeof el.className === "string" ? el.className : ""}`.toLowerCase();
            if (r.width >= vw * 0.85 && r.height >= vh * 0.85) {
              const looksLikeLoader =
                /preload|loader|loading|splash|intro|curtain|cursor-wait/.test(cls) ||
                st.cursor === "wait" ||
                /^\d{1,3}%?$/.test(txt) ||
                (txt.length === 0 && !el.querySelector("canvas, video, img"));
              if (looksLikeLoader) return true;
            }
            // Small floating numeric counter during WebGL load (e.g. "047" / "92%")
            if (
              r.width < 220 &&
              r.height < 100 &&
              /^\d{2,3}%?$/.test(txt) &&
              Number(txt.replace("%", "")) < 100
            ) {
              return true;
            }
          }
          return false;
        })
        .catch(() => false);
      if (!hasPreloader) break;
      await page.waitForTimeout(350);
    }

    // Progressive scroll across full document (up to 18000px) to trigger lazy-load & IntersectionObserver reveals
    await page.evaluate(async () => {
      const maxScroll = Math.min(document.documentElement.scrollHeight, 18000);
      const step = 620;
      for (let y = 0; y <= maxScroll; y += step) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 110));
      }
      // Wait briefly for lazy images to decode
      const imgs = Array.from(document.querySelectorAll("img"));
      await Promise.race([
        Promise.all(
          imgs
            .filter((img) => !img.complete)
            .slice(0, 24)
            .map(
              (img) =>
                new Promise<void>((res) => {
                  img.addEventListener("load", () => res(), { once: true });
                  img.addEventListener("error", () => res(), { once: true });
                })
            )
        ),
        new Promise((r) => setTimeout(r, 1800))
      ]);
      window.scrollTo(0, 0);
    });

    if (input.waitMs > 0) {
      await page.waitForTimeout(input.waitMs);
    }

    // Dismiss obvious cookie banners/overlays so captures stay clean
    await page.evaluate(() => {
      const overlayPatterns =
        /cookie|consent|gdpr|onetrust|cookiebot|didomi|usercentrics|privacy-banner|intercom|crisp-client|hubspot-messages/i;
      const fixedEls = Array.from(
        document.querySelectorAll<HTMLElement>("div, aside, section, dialog")
      );
      for (const el of fixedEls) {
        const st = getComputedStyle(el);
        if (st.position !== "fixed" && st.position !== "sticky") continue;
        const idClass = `${el.id || ""} ${typeof el.className === "string" ? el.className : ""}`;
        const aria = el.getAttribute("aria-label") || "";
        if (overlayPatterns.test(idClass) || overlayPatterns.test(aria)) {
          const rect = el.getBoundingClientRect();
          if (rect.height > 32 && rect.height < window.innerHeight * 0.75) {
            el.style.setProperty("display", "none", "important");
          }
        }
      }
    });

    // Segment the DOM into top-level semantic sections & compute high-fidelity DNA
    const rawPage: RawPagePayload = await page.evaluate(
      ({
        maxSections,
        customSelector
      }: {
        maxSections: number;
        customSelector: string;
      }) => {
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

        const collectTopLevelBlocks = (): HTMLElement[] => {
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

        const classifySection = (
          el: HTMLElement,
          idx: number,
          total: number,
          y: number,
          h: number,
          heading: string,
          text: string,
          layoutType: string
        ): { category: ReferenceCategory; title: string } => {
          const tag = el.tagName.toLowerCase();
          const idAndText = `${el.id} ${heading} ${text.slice(0, 260)}`.toLowerCase();

          if ((tag === "header" || tag === "nav") && y < 240 && h < 240) {
            return { category: "navbar", title: "Barra de navegación" };
          }
          if (
            tag === "footer" ||
            (idx === total - 1 && /copyright|©|privacy|terms|all rights|volver arriba/i.test(text))
          ) {
            return { category: "footer", title: "Footer" };
          }
          if (y < 260 && h >= 240) {
            return {
              category: "hero",
              title: heading ? `Hero — ${heading.slice(0, 44)}` : "Hero principal"
            };
          }
          if (
            /\b(pricing|plans|precios|planes|\/mo|\/month|per month|enterprise|starter|pro plan)\b/i.test(
              idAndText
            )
          ) {
            return {
              category: "pricing",
              title: heading ? `Pricing — ${heading.slice(0, 40)}` : "Tabla de precios"
            };
          }
          if (
            /\b(trusted by|used by|customers|testimonials|what people say|reviews|logos|clientes)\b/i.test(
              idAndText
            ) &&
            h < 720
          ) {
            return {
              category: "social-proof",
              title: heading ? `Social Proof — ${heading.slice(0, 38)}` : "Prueba social"
            };
          }
          if (
            /\b(get started|start free|book a demo|ready to|try it|join now|empezar|hablemos|contacto|contact us)\b/i.test(
              idAndText
            ) &&
            idx >= total - 3
          ) {
            return {
              category: "cta",
              title: heading ? `CTA — ${heading.slice(0, 42)}` : "Banda CTA / Contacto"
            };
          }
          // Detect editorial index / numbered hairline lists (e.g. "01", "02", "(01)")
          const numberedHits = (text.match(/\b0[1-6]\b/g) || []).length;
          if (
            numberedHits >= 2 ||
            /\(\s*0\d\s*\)/.test(heading) ||
            /\b(sobre m[ií]|about|manifesto|experiencia|archive|index|indice)\b/i.test(idAndText)
          ) {
            return {
              category: "editorial-index",
              title: heading ? `Editorial — ${heading.slice(0, 40)}` : "Índice editorial"
            };
          }
          // Only suggest bento when explicitly named bento or multi-card grid (>= 3 card-like cells)
          const gridChildren =
            layoutType === "grid"
              ? Array.from(el.querySelectorAll<HTMLElement>(":scope > div, :scope > article, :scope > ul > li"))
              : [];
          if (
            /\bbento\b/i.test(`${el.id} ${typeof el.className === "string" ? el.className : ""} ${heading}`) ||
            (layoutType === "grid" && gridChildren.length >= 4 && h > 400)
          ) {
            return {
              category: "bento",
              title: heading ? `Bento — ${heading.slice(0, 40)}` : "Bento Grid"
            };
          }
          if (
            el.querySelector("table") ||
            /\b(dashboard|workspace|analytics|metrics)\b/i.test(idAndText)
          ) {
            return {
              category: el.querySelector("table") ? "data-table" : "dashboard-shell",
              title: heading ? `App UI — ${heading.slice(0, 40)}` : "Interfaz de producto"
            };
          }
          const articleCards = el.querySelectorAll("article").length;
          if (articleCards >= 3) {
            return {
              category: "card-system",
              title: heading ? `Cards — ${heading.slice(0, 40)}` : "Sistema de cards"
            };
          }
          if (heading) {
            return { category: "feature-band", title: heading.slice(0, 52) };
          }
          return { category: "feature-band", title: `Sección ${idx + 1}` };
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

        const googleFontsUrls = Array.from(
          document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"], link[href*="fonts.googleapis.com"]')
        )
          .map((l) => l.href)
          .filter((href) => /fonts\.googleapis\.com\/css/i.test(href));

        const blocks = collectTopLevelBlocks();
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
      },
      {
        maxSections: input.maxSections,
        customSelector: input.selector?.trim() || ""
      }
    );

    // Capture full-page overview (capped at 12000px for crisp full-page library support)
    let fullPageImagePath: string | null = null;
    try {
      const overviewHeight = Math.min(rawPage.docHeight, 12000);
      const overviewFile = path.join(stagingDir, "full-page.jpg");
      await page.screenshot({
        path: overviewFile,
        type: "jpeg",
        quality: 82,
        fullPage: true,
        clip: { x: 0, y: 0, width: 1440, height: Math.max(400, overviewHeight) }
      });
      fullPageImagePath = normalizePosix(overviewFile);
    } catch {
      fullPageImagePath = null;
    }

    // Helper to hide/restore fixed/sticky overlays during internal section captures
    const setFixedOverlaysHidden = async (hidden: boolean) => {
      await page
        .evaluate((shouldHide: boolean) => {
          const all = Array.from(document.querySelectorAll<HTMLElement>("header, nav, div, aside"));
          for (const el of all) {
            if (shouldHide) {
              const st = getComputedStyle(el);
              if (st.position === "fixed" || st.position === "sticky") {
                const r = el.getBoundingClientRect();
                if (r.height > 0 && r.height < window.innerHeight * 0.45) {
                  el.dataset.rqPrevVis = el.style.visibility || "";
                  el.style.setProperty("visibility", "hidden", "important");
                }
              }
            } else if ("rqPrevVis" in el.dataset) {
              const prev = el.dataset.rqPrevVis || "";
              if (prev) el.style.visibility = prev;
              else el.style.removeProperty("visibility");
              delete el.dataset.rqPrevVis;
            }
          }
        }, hidden)
        .catch(() => {});
    };

    const candidates: ExtractedSectionCandidate[] = [];

    // Viewport-bands fallback for WebGL/canvas-heavy sites when requested or when DOM yielded 0 blocks
    const useViewportBands =
      input.viewportMode === "viewport-bands" || rawPage.sections.length === 0;

    if (useViewportBands) {
      const bandHeight = 900;
      const totalBands = Math.min(
        input.maxSections,
        Math.max(1, Math.ceil(Math.min(rawPage.docHeight, 7200) / bandHeight))
      );
      for (let i = 0; i < totalBands; i++) {
        const sectionId = `sec-${String(i + 1).padStart(2, "0")}`;
        const desktopFile = path.join(stagingDir, `${sectionId}-desktop.jpg`);
        const clipY = i * bandHeight;
        const clipH = Math.min(bandHeight, Math.max(300, rawPage.docHeight - clipY));
        try {
          if (i > 0) await setFixedOverlaysHidden(true);
          await page.screenshot({
            path: desktopFile,
            type: "jpeg",
            quality: 90,
            fullPage: true,
            clip: { x: 0, y: clipY, width: 1440, height: clipH }
          });
        } catch {
          continue;
        } finally {
          if (i > 0) await setFixedOverlaysHidden(false);
        }

        candidates.push({
          sectionId,
          index: i,
          tag: "div",
          selector: `body`,
          suggestedCategory: i === 0 ? "hero" : i === totalBands - 1 ? "footer" : "feature-band",
          suggestedTitle: i === 0 ? "Viewport 1 (Hero / Above the fold)" : `Viewport ${i + 1}`,
          sectionTone: rawPage.paletteSummary.tone,
          bbox: { x: 0, y: clipY, width: 1440, height: clipH },
          desktopImagePath: normalizePosix(desktopFile),
          mobileImagePath: null,
          metrics: {
            width: 1440,
            height: clipH,
            paddingY: 0,
            paddingTop: 0,
            paddingBottom: 0,
            paddingX: 0,
            maxWidth: "1440px",
            layoutType: "block",
            gridColumns: "",
            gap: "",
            fontFamilies: rawPage.fontFamilies,
            googleFontsUrls: rawPage.googleFontsUrls,
            headingPx: null,
            headingWeight: "",
            headingLineHeight: "",
            headingLetterSpacing: "",
            bodyPx: null,
            eyebrowFont: "",
            eyebrowPx: null,
            buttonFont: "",
            buttonPx: null,
            borderRadius: "0px",
            backgroundColor: rawPage.paletteSummary.bg,
            backgroundGradient: "",
            textColor: rawPage.paletteSummary.text,
            mutedTextColor: "",
            accentColor: "",
            borderColor: "",
            boxShadow: "",
            sectionTone: rawPage.paletteSummary.tone,
            hasMedia: true,
            hasInteractive: false,
            truncated: false
          },
          headingText: "",
          textSnippet: "",
          cleanHtmlPreview: "",
          skeletonHtml: ""
        });
      }
    } else {
      for (let i = 0; i < rawPage.sections.length; i++) {
        const sec = rawPage.sections[i];
        const sectionId = `sec-${String(i + 1).padStart(2, "0")}`;
        const desktopFile = path.join(stagingDir, `${sectionId}-desktop.jpg`);

        const clipX = Math.max(0, Math.min(sec.bbox.x, rawPage.docWidth - 10));
        const clipY = Math.max(0, Math.min(sec.bbox.y, rawPage.docHeight - 10));
        const clipW = Math.max(100, Math.min(sec.bbox.width, rawPage.docWidth - clipX, 1440));
        const clipH = Math.max(52, Math.min(sec.bbox.height, rawPage.docHeight - clipY, 2400));

        // Hide fixed headers on internal sections below fold so navbars don't overlap section crops
        const shouldHideFixed = sec.suggestedCategory !== "navbar" && clipY > 120;

        try {
          if (shouldHideFixed) await setFixedOverlaysHidden(true);
          await page.screenshot({
            path: desktopFile,
            type: "jpeg",
            quality: 90,
            fullPage: true,
            clip: { x: clipX, y: clipY, width: clipW, height: clipH }
          });
        } catch {
          continue;
        } finally {
          if (shouldHideFixed) await setFixedOverlaysHidden(false);
        }

        candidates.push({
          sectionId,
          index: i,
          tag: sec.tag,
          selector: sec.selector,
          suggestedCategory: sec.suggestedCategory,
          suggestedTitle: sec.suggestedTitle,
          sectionTone: sec.sectionTone,
          bbox: sec.bbox,
          desktopImagePath: normalizePosix(desktopFile),
          mobileImagePath: null,
          metrics: sec.metrics,
          headingText: sec.headingText,
          textSnippet: sec.textSnippet,
          cleanHtmlPreview: sec.cleanHtmlPreview,
          skeletonHtml: sec.skeletonHtml
        });
      }
    }

    // Optional mobile pass (390x844)
    if (input.includeMobile && candidates.length > 0 && !useViewportBands) {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(500);
      for (const cand of candidates) {
        try {
          const loc = page.locator(cand.selector).first();
          if ((await loc.count()) > 0 && (await loc.isVisible())) {
            const mobileFile = path.join(stagingDir, `${cand.sectionId}-mobile.jpg`);
            await loc.screenshot({ path: mobileFile, type: "jpeg", quality: 86 });
            cand.mobileImagePath = normalizePosix(mobileFile);
          }
        } catch {
          // ignore mobile crop failures
        }
      }
    }

    // Sync outline with actually captured candidates
    const finalDesignTokens: PageDesignTokens = {
      ...rawPage.designTokens,
      sectionCount: candidates.length,
      sectionsOutline: candidates.map((c) => ({
        sectionId: c.sectionId,
        index: c.index,
        category: c.suggestedCategory,
        title: c.suggestedTitle,
        tone: c.sectionTone,
        height: c.bbox.height,
        layoutType: c.metrics.layoutType,
        headingText: c.headingText,
        imageFileName: path.basename(c.desktopImagePath)
      }))
    };

    const result: UrlExtractionResult = {
      extractionId,
      url: input.url,
      hostname: parsedUrl.hostname.replace(/^www\./i, ""),
      pageTitle: rawPage.pageTitle,
      pageDescription: rawPage.pageDescription,
      extractedAt: new Date().toISOString(),
      stagingDir: normalizePosix(stagingDir),
      fullPageImagePath,
      fontFamilies: rawPage.fontFamilies,
      googleFontsUrls: rawPage.googleFontsUrls,
      paletteSummary: rawPage.paletteSummary,
      designTokens: finalDesignTokens,
      sections: candidates
    };

    await fsp.writeFile(
      path.join(stagingDir, "extraction.json"),
      JSON.stringify(result, null, 2) + "\n",
      "utf-8"
    );

    return result;
  } finally {
    await browser.close().catch(() => {});
  }
}

let sharedBrowser: Browser | null = null;
let sharedBrowserPromise: Promise<Browser> | null = null;
let sharedBrowserIdleTimer: NodeJS.Timeout | null = null;
const SHARED_BROWSER_IDLE_MS = 3 * 60 * 1000;

function resetSharedBrowserIdleTimer() {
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

async function pruneOldReviewCaptures(dir: string, keep = 24): Promise<void> {
  try {
    const names = (await fsp.readdir(dir)).filter((n) => /^review-.*\.(jpg|webp)$/i.test(n));
    if (names.length <= keep) return;
    const stats = await Promise.all(
      names.map(async (name) => {
        const full = path.join(dir, name);
        const st = await fsp.stat(full).catch(() => null);
        return { full, mtime: st?.mtimeMs ?? 0 };
      })
    );
    stats.sort((a, b) => b.mtime - a.mtime);
    for (const stale of stats.slice(keep)) {
      await fsp.unlink(stale.full).catch(() => {});
    }
  } catch {
    // ignore cleanup errors
  }
}

/**
 * Fast, low-token manual full-page inspector for a local Canvas prototype:
 * 1) Reuses a warm headless Chromium instance (~1.1s–1.6s).
 * 2) Runs deterministic 0-token DOM/CSS/contrast/fold/distortion/ultrawide checks across
 *    ALL 6 viewports (Mobile 390, Tablet 768, HD 720p, Desktop 1200, 2K 2560, 4K 3840).
 * 3) Smart Vision Captures: captures 4 orthogonal viewports by default (Mobile, Tablet,
 *    HD 720p, 4K) — or 2 on mobile-only frames — and auto-escalates Desktop/2K ONLY if
 *    their DOM audit finds an exclusive issue, plus 1 bottom band if a landing > 2300px.
 *    Caps capture width at 1024px via CDP scale for crisp readability with ~35-45% fewer tokens.
 */
export async function inspectLocalPreview(params: {
  url: string;
  outDir: string;
  filePrefix: string;
  width?: number;
  height?: number;
  multiDevice?: boolean;
  viewportPreset?: "desktop" | "tablet" | "mobile" | "custom";
  automatic?: { budget: number; width: number; region?: string; compact?: boolean; target?: string };
  isCancelled?: () => boolean;
}): Promise<VisualReviewReport & { incomplete?: boolean }> {
  const startedAt = Date.now();
  const baseWidth = Math.max(200, Math.min(3840, Math.round(params.width ?? 1200)));
  const baseHeight = Math.max(200, Math.min(2160, Math.round(params.height ?? 780)));
  const multiDevice = params.multiDevice ?? true;
  const isMobileOnlyFrame = params.viewportPreset === "mobile";
  await fsp.mkdir(params.outDir, { recursive: true });

  const presets: Array<{
    id: string;
    label: string;
    width: number;
    height: number;
    maxCapH: number;
    captureByDefault: boolean;
    checkFold?: boolean;
  }> = multiDevice
    ? isMobileOnlyFrame
      ? [
          {
            id: "mobile",
            label: "Mobile 390×820",
            width: 390,
            height: 820,
            maxCapH: 1800,
            captureByDefault: true,
            checkFold: true
          },
          {
            id: "tablet",
            label: "Tablet 768×900",
            width: 768,
            height: 900,
            maxCapH: 1800,
            captureByDefault: true
          }
        ]
      : [
          {
            id: "mobile",
            label: "Mobile 390×820",
            width: 390,
            height: 820,
            maxCapH: 1800,
            captureByDefault: true,
            checkFold: true
          },
          {
            id: "tablet",
            label: "Tablet 768×900",
            width: 768,
            height: 900,
            maxCapH: 1800,
            captureByDefault: true
          },
          {
            id: "hd720",
            label: "HD 1280×720",
            width: 1280,
            height: 720,
            maxCapH: 1800,
            captureByDefault: true,
            checkFold: true
          },
          {
            id: "desktop",
            label: "Desktop 1200×780",
            width: 1200,
            height: 780,
            maxCapH: 1800,
            captureByDefault: false
          },
          {
            id: "2k",
            label: "2K 2560×1440",
            width: 2560,
            height: 1440,
            maxCapH: 1800,
            captureByDefault: false
          },
          {
            id: "4k",
            label: "4K 3840×2160",
            width: 3840,
            height: 2160,
            maxCapH: 2200,
            captureByDefault: true
          }
        ]
    : [
        {
          id: "current",
          label: `${baseWidth}×${baseHeight}`,
          width: baseWidth,
          height: baseHeight,
          maxCapH: 2200,
          captureByDefault: true,
          checkFold: true
        }
      ];

  const browser = await acquireSharedBrowser();
  const auto = params.automatic;
  if (multiDevice) {
    for (let i=presets.length-1;i>=0;i--) {
      const vp=presets[i];
      if ((vp.width===baseWidth && vp.height===baseHeight) || (auto?.compact && vp.width>768)) presets.splice(i,1);
    }
    presets.unshift({ id: "current", label: baseWidth + "×" + baseHeight, width: baseWidth, height: baseHeight, maxCapH: 2200, captureByDefault: true, checkFold:true });
  }
  const firstVp = presets[0];
  const context = await browser.newContext({
    viewport: { width: firstVp.width, height: firstVp.height },
    deviceScaleFactor: 1
  });

  const consoleErrors: string[] = [];
  const networkErrors: string[] = [];
  const testedViewports: string[] = [];
  const pending: Array<VisualReviewFinding & { status: "unverified" }> = [];

  try {
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);

    page.on("pageerror", (err) => {
      if (consoleErrors.length < 4) {
        consoleErrors.push(err.message.slice(0, 140));
      }
    });
    page.on("console", (msg) => {
      if (msg.type() === "error" && consoleErrors.length < 4) {
        const txt = msg.text().trim();
        if (txt && !/favicon\.ico/i.test(txt)) {
          consoleErrors.push(txt.slice(0, 140));
        }
      }
    });
    page.on("response", (res) => {
      if (res.status() >= 400 && networkErrors.length < 4) {
        const reqUrl = res.url();
        if (!/favicon\.ico/i.test(reqUrl)) {
          networkErrors.push(`${res.status()} ${reqUrl.slice(0, 110)}`);
        }
      }
    });

    page.on("requestfailed", request => {
      if (["image","font"].includes(request.resourceType()) && networkErrors.length < 4)
        networkErrors.push(request.resourceType() + " " + request.url().split("?")[0].slice(0,90));
    });
    await page.goto(params.url, { waitUntil: "domcontentloaded", timeout: 15000 });
    await page.waitForLoadState("networkidle", { timeout: 2200 }).catch(() => {});
    await page.waitForTimeout(110);

    // A breakpoint can activate a new face. Wait for layout on both sides of
    // font loading, with a host-side deadline even if a page suspends its rAF.
    const settleViewport = async (viewport: string) => {
      const unverified = (message: string) => pending.push({
        viewport, message, severity: "warn", category: "integration", status: "unverified"
      });
      try {
        await page.waitForFunction(async () => {
          const paint = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
          await paint();
          // Below-the-fold images can remain pending forever without a scroll.
          // Decode only embedded sources here, never additional remote resources.
          const lazy = Array.from(document.images).filter(img =>
            img.loading === "lazy" && !img.complete && !img.srcset && !img.closest("picture") &&
            img.src.startsWith("data:image/") && img.getClientRects().length
          ).slice(0, 32);
          for (const img of lazy) img.loading = "eager";
          await Promise.allSettled(lazy.map(img => img.decode()));
          for (const img of lazy) img.loading = "lazy";
          await document.fonts.ready;
          await paint();
          return document.fonts.status === "loaded";
        }, undefined, { timeout: 2200, polling: 50 });
        const failed = await page.evaluate(() => Array.from(document.fonts)
          .filter(face => face.status === "error").map(face => face.family));
        if (failed.length) unverified("No se pudieron cargar las fuentes " + [...new Set(failed)].join(", ").slice(0, 90));
        // A staggered entrance may temporarily put controls outside an
        // overflow clip. Let it finish before measuring the actual layout.
        // Never advance the timeline or wait for loops and scroll scrubbing.
        await page.waitForFunction(() => {
          type Tween = {
            isActive(): boolean; totalDuration(): number; repeat(): number; targets(): unknown[];
            scrollTrigger?: unknown; parent?: { scrollTrigger?: unknown };
          };
          type Timeline = { getChildren(nested: boolean, tweens: boolean, timelines: boolean): Tween[] };
          const timeline = (window as Window & { gsap?: { globalTimeline?: Timeline } }).gsap?.globalTimeline;
          if (typeof timeline?.getChildren !== "function") return true;
          const controls = "button,a[href],input,select,textarea,[role=button]";
          return !timeline.getChildren(true, true, false).slice(0, 100).some(tween =>
            !tween.scrollTrigger && !tween.parent?.scrollTrigger && tween.repeat() >= 0 &&
            tween.totalDuration() <= 2.5 && tween.isActive() && tween.targets().slice(0, 60).some(el =>
              el instanceof Element && el.getClientRects().length && (el.matches(controls) || el.querySelector(controls))));
        }, undefined, { timeout: 2700, polling: 60 }).catch(() =>
          unverified("No se pudo confirmar la posición final de los controles animados."));
        return true;
      } catch {
        unverified("No se pudo confirmar que las fuentes y la vista terminaran de renderizarse.");
        return false;
      }
    };

    // Quick scroll pass ONLY if the page has opacity:0 reveal blocks
    const needsScrollTrigger = !params.isCancelled?.() && await page
      .evaluate(() => {
        if (document.documentElement.scrollHeight <= window.innerHeight + 80) return false;
        const els = document.querySelectorAll<HTMLElement>("section, article, main > div");
        for (const el of Array.from(els).slice(0, 30)) {
          if (Number(getComputedStyle(el).opacity) < 0.05) return true;
        }
        return false;
      })
      .catch(() => false);

    if (needsScrollTrigger) {
      await page.evaluate(async () => {
        const maxY = Math.min(document.documentElement.scrollHeight, 9600);
        for (let y = 0; y <= maxY; y += 720) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 40));
        }
        window.scrollTo(0, 0);
      });
      await page.waitForTimeout(90);
    }

    const stamp = Date.now();
    const screenshots: VisualReviewReport["screenshots"] = [];
    const dedupFindings = new Map<string, VisualReviewFinding & { viewports: Set<string> }>();
    const sectionsBySize = new Map<string, { visible: number; absent: string[]; canReveal: boolean }>();
    let primaryScrollWidth = baseWidth;
    let primaryScrollHeight = baseHeight;

    const runDomAuditAtViewport = async (
      vpLabel: string,
      vpW: number,
      _vpH: number,
      checkFold: boolean,
      compareSections = presets.length > 1
    ) => {
      const domAudit = await page.evaluate(
        ({ isUltrawide, checkFold: doCheckFold, compareSections }: { isUltrawide: boolean; checkFold: boolean; compareSections: boolean }) => {
          const findings: Array<{
            severity: "error" | "warn";
            category:
              | "overflow"
              | "clipping"
              | "overlap"
              | "broken-media"
              | "hidden-section"
              | "contrast"
              | "ultrawide";
            selector?: string;
            message: string;
            suggestedColor?: "#000" | "#fff";
            opacityTarget?: string;
            wrapTarget?: string;
            fitTarget?: string;
            verticalSpace?: { top: number; bottom: number; height: number; excess: number };
            growTarget?: string;
          }> = [];

          const vw = window.innerWidth;
          const vh = window.innerHeight;
          const docEl = document.documentElement;
          const scrollWidth = Math.max(docEl.scrollWidth, document.body?.scrollWidth ?? 0);
          const scrollHeight = Math.max(docEl.scrollHeight, document.body?.scrollHeight ?? 0, vh);

          const describeEl = (el: Element): string => {
            // Findings double as selectors for the next crop. Never focus the
            // first similar card when the affected one is further down the page.
            const unique = (selector: string) => {
              const matches = document.querySelectorAll(selector);
              return matches.length === 1 && matches[0] === el;
            };
            let path = "";
            for (let node: Element | null = el; node; node = node.parentElement) {
              const suffix = path ? ">" + path : "";
              const id = "#" + CSS.escape(node.id) + suffix;
              if (node.id && unique(id)) return id;
              const tag = CSS.escape(node.localName);
              // Prefer a unique component over a lone tag. Its class keeps a
              // local fix scoped if another paragraph or grid appears later.
              for (const cls of Array.from(node.classList).slice(0, 2)) {
                if (cls.length > 36) continue;
                const candidate = tag + "." + CSS.escape(cls) + suffix;
                if (unique(candidate)) return candidate;
              }
              if (unique(tag + suffix)) return tag + suffix;
              let index = 1;
              for (let prev = node.previousElementSibling; prev; prev = prev.previousElementSibling) {
                if (prev.localName === node.localName) index++;
              }
              path = tag + ":nth-of-type(" + index + ")" + suffix;
              if (unique(path)) return path;
            }
            return path;
          };

          const hidden = new Map<HTMLElement, boolean>();
          const isHiddenAncestor = (el: HTMLElement): boolean => {
            const known = hidden.get(el);
            if (known !== undefined) return known;
            const st = getComputedStyle(el);
            const skip = el.getAttribute("aria-hidden") === "true" || st.display === "none" ||
              st.visibility === "hidden" || st.contentVisibility === "hidden" ||
              st.clipPath === "inset(50%)" || st.clip === "rect(0px, 0px, 0px, 0px)" ||
              (!!el.parentElement && isHiddenAncestor(el.parentElement));
            hidden.set(el, skip);
            return skip;
          };

          const isClippedHorizontallyByAncestor = (el: HTMLElement): boolean => {
            let cur = el.parentElement;
            while (cur && cur !== document.documentElement) {
              const st = getComputedStyle(cur);
              if (st.overflowX === "hidden" || st.overflowX === "clip") {
                const cr = cur.getBoundingClientRect();
                if (cr.right <= vw + 3 && cr.left >= -3) return true;
              }
              cur = cur.parentElement;
            }
            return false;
          };

          // 1) Horizontal overflow (accurate culprit attribution, ignoring overflow-x:hidden children)
          if (scrollWidth > vw + 2) {
            const culprits: string[] = [];
            let fitTarget: string | undefined;
            for (const el of Array.from(document.querySelectorAll<HTMLElement>("body *"))) {
              if (culprits.length >= 3) break;
              const r = el.getBoundingClientRect();
              if (r.width === 0 || r.height === 0) continue;
              if (r.right > vw + 3 || r.left < -3) {
                if (!isHiddenAncestor(el) && !isClippedHorizontallyByAncestor(el)) {
                  culprits.push(describeEl(el));
                  if (culprits.length === 1 && el.matches("main,section,article,div") &&
                      !el.closest('[aria-roledescription="carousel" i],.swiper,.slick-slider')) {
                    const st = getComputedStyle(el);
                    if (st.display === "grid" && st.position === "static" && st.transform === "none" &&
                        st.minWidth.endsWith("px") && parseFloat(st.minWidth) > vw) fitTarget = culprits[0];
                  }
                }
              }
            }
            findings.push({
              severity: "error",
              category: "overflow",
              selector: culprits[0],
              fitTarget,
              message: `Desborde horizontal: scrollWidth ${scrollWidth}px > viewport ${vw}px${
                culprits.length > 0 ? ` (${culprits.join(", ")})` : ""
              }`
            });
          }

          // 2) Broken images, distorted images & unhydrated Lucide icons
          let brokenMediaCount = 0;
          let distortedCount = 0;
          for (const img of Array.from(document.querySelectorAll<HTMLImageElement>("img"))) {
            if (isHiddenAncestor(img)) continue;
            const st = getComputedStyle(img);
            if (!img.complete || img.naturalWidth === 0) {
              if (brokenMediaCount < 3) {
                brokenMediaCount++;
                findings.push({
                  severity: "error",
                  category: "broken-media",
                  selector: describeEl(img),
                  message: `Imagen rota o sin cargar: ${(img.getAttribute("src") || "(sin src)").slice(0, 80)}`
                });
              }
              continue;
            }
            if (distortedCount < 2 && img.naturalHeight > 0) {
              const r = img.getBoundingClientRect();
              const objFit = st.objectFit || "fill";
              if (r.width >= 48 && r.height >= 48 && objFit === "fill") {
                const natRatio = img.naturalWidth / img.naturalHeight;
                const renRatio = r.width / r.height;
                const dist = Math.max(natRatio / renRatio, renRatio / natRatio);
                if (dist > 1.38) {
                  distortedCount++;
                  findings.push({
                    severity: "warn",
                    category: "broken-media",
                    selector: describeEl(img),
                    message: `Imagen deformada (${dist.toFixed(2)}× sin object-fit: cover/contain)`
                  });
                }
              }
            }
          }
          const unhydratedIcons = Array.from(
            document.querySelectorAll<HTMLElement>("i[data-lucide]")
          ).filter((el) => !el.querySelector("svg") && !isHiddenAncestor(el));
          if (unhydratedIcons.length > 0) {
            findings.push({
              severity: "warn",
              category: "broken-media",
              selector: describeEl(unhydratedIcons[0]),
              message: `${unhydratedIcons.length} icono(s) Lucide sin renderizar`
            });
          }

          // 3) Sample actual text, not the concatenated text of each ancestor.
          // A wrapper may set overflow while a child owns all the visible glyphs.
          const texts = new Map<HTMLElement, string>();
          const clipped = new Set<HTMLElement>();
          const carousel = '[aria-roledescription="carousel" i],.swiper,.slick-slider';
          const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          const range = document.createRange();
          for (let i = 0; i < 2400 && texts.size < 220; i++) {
            const node = walker.nextNode();
            if (!node) break;
            const el = node.parentElement;
            if (!el || !(el instanceof HTMLElement) || el.matches("script, style, noscript, option, textarea")) continue;
            const text = node.nodeValue?.trim();
            if (!text || isHiddenAncestor(el)) continue;
            texts.set(el, (texts.get(el) || "") + text.slice(0, 36));
            if (clipped.size >= 2 || text.length < 4) continue;
            for (let box: HTMLElement | null = el; box && box !== document.documentElement; box = box.parentElement) {
              if (clipped.has(box)) break;
              const st = getComputedStyle(box);
              if (st.textOverflow === "ellipsis" || Number(st.webkitLineClamp) > 0) break;
              const cropX = (st.overflowX === "hidden" || st.overflowX === "clip") &&
                box.clientWidth > 16 && box.scrollWidth > box.clientWidth + 4;
              const cropY = (st.overflowY === "hidden" || st.overflowY === "clip") &&
                box.clientHeight > 8 && box.scrollHeight > box.clientHeight + 4;
              if (!cropX && !cropY) continue;
              if (box !== el && el.closest(carousel)) break;
              range.selectNodeContents(node);
              const ink = range.getBoundingClientRect();
              const rect = box.getBoundingClientRect();
              // Direct lines after a break may be entirely below a fixed-height
              // paragraph. Offstage descendants may instead belong to a slider.
              const lostLine = box === el && cropY && ink.top >= rect.bottom &&
                el.matches("p,li,dd,blockquote,pre") && !el.closest(carousel);
              if (!ink.width || !ink.height || ink.left >= rect.right || ink.right <= rect.left ||
                  (ink.top >= rect.bottom && !lostLine) || ink.bottom <= rect.top) continue;
              const clippedX = cropX && (ink.left < rect.left - 4 || ink.right > rect.right + 4);
              const clippedY = cropY && (ink.top < rect.top - 4 || ink.bottom > rect.bottom + 4);
              if (!clippedX && !clippedY) continue;
              clipped.add(box);
              findings.push({
                severity: "warn",
                category: "clipping",
                selector: describeEl(box),
                wrapTarget: clippedX && !cropY && !el.closest("pre,code,textarea") ? describeEl(el) : undefined,
                growTarget: clippedY && !cropX && box === el && el.matches("p,li,dd,blockquote") &&
                  st.position === "static" && !el.closest(carousel + ",details,[aria-expanded],[aria-controls]") &&
                  !el.querySelector("img,svg,video,button,input,canvas") ? describeEl(el) : undefined,
                message: `Texto posiblemente recortado en "${text.slice(0, 36)}" (${box.scrollWidth}×${box.scrollHeight} en ${box.clientWidth}×${box.clientHeight})`
              });
              break;
            }
          }

          // 4) Collapsed or stuck-invisible major sections
          // A frame captured partway through a finite entrance has transient
          // contrast. Use its explicit destination without advancing the page.
          const entering = new Map<Element, number>();
          for (const animation of document.getAnimations()) {
            const effect = animation.effect;
            if (!(effect instanceof KeyframeEffect) || !effect.target || effect.pseudoElement ||
                animation.playState !== "running" || animation.playbackRate <= 0 ||
                animation.timeline !== document.timeline) continue;
            const timing = effect.getTiming();
            if (timing.iterations !== 1 || timing.direction !== "normal") continue;
            const frames = effect.getKeyframes();
            const end = Number(frames.at(-1)?.opacity);
            if (end > Number(frames[0]?.opacity)) entering.set(effect.target, end);
          }
          const controlled = new Set(Array.from(document.querySelectorAll("[aria-controls],[popovertarget]"))
            .flatMap(el => (el.getAttribute("aria-controls") || el.getAttribute("popovertarget") || "").split(/\s+/).filter(Boolean)));
          const conditional = carousel + ',[hidden],[inert],[aria-hidden="true"],[role="tabpanel"],[role="dialog"],dialog,details,nav,aside,[popover]';
          // A hidden control, modal, animation or alternate layout may be waiting
          // for an action. Retain the finding but do not force a visibility state.
          const staticContent = (el: HTMLElement) => {
            if (el.closest(conditional + ',button,summary,[aria-expanded],[aria-controls],[aria-live],[data-state],[data-aos],[data-animate],[onclick],[onmouseenter],[role="menu"],[role="tooltip"]')) return false;
            for (let cur: HTMLElement | null = el; cur; cur = cur.parentElement) {
              if (controlled.has(cur.id) || /\b(?:modal|drawer|accordion|popover|carousel|slider|tooltip|reveal|desktop-only|mobile-only)\b/i.test(cur.id + " " + cur.className)) return false;
              const st = getComputedStyle(cur);
              if (st.position === "fixed" || st.position === "absolute" || st.animationName !== "none" ||
                  st.transitionDuration.split(",").some(t => parseFloat(t) > 0) || cur.getAnimations().length) return false;
            }
            return true;
          };
          // Limit changes to a single static owner and its sole content branch.
          // Restoring opacity on a shared wrapper could expose unrelated content.
          const opacityOwner = (el: HTMLElement) => {
            if (!staticContent(el)) return;
            let owner: HTMLElement | undefined;
            let isolated = true;
            for (let cur: HTMLElement | null = el; cur; cur = cur.parentElement) {
              const st = getComputedStyle(cur);
              if (st.display !== "contents" && Number(st.opacity) < 1) {
                if (owner || !isolated || cur.matches("html,body")) return;
                owner = cur;
              }
              const parent: HTMLElement | null = cur.parentElement;
              if (parent && (parent.childElementCount > 1 || Array.from(parent.childNodes)
                .some(node => node.nodeType === Node.TEXT_NODE && node.textContent?.trim()))) isolated = false;
            }
            return owner;
          };
          const hiddenSections: HTMLElement[] = [];
          for (const sec of Array.from(
            document.querySelectorAll<HTMLElement>("header, main, section, article, footer, h1")
          )) {
            if (hiddenSections.length >= 2) break;
            if (isHiddenAncestor(sec) || sec.closest(carousel) || hiddenSections.some(parent => parent.contains(sec))) continue;
            const st = getComputedStyle(sec);
            const r = sec.getBoundingClientRect();
            const textLen = (sec.innerText || "").trim().length;
            let opacity = 1;
            for (let cur: HTMLElement | null = sec; cur; cur = cur.parentElement) {
              const style = getComputedStyle(cur);
              if (style.display !== "contents") opacity *= entering.get(cur) ?? Number(style.opacity);
            }
            if (textLen > (sec.localName === "h1" ? 0 : 12) && opacity < 0.08) {
              hiddenSections.push(sec);
              const owner = opacityOwner(sec);
              findings.push({
                severity: "error",
                category: "hidden-section",
                selector: describeEl(sec),
                opacityTarget: owner ? describeEl(owner) : undefined,
                message: `Sección invisible (opacity: ${opacity.toFixed(2)}) con contenido textual`
              });
            } else if (textLen > 12 && sec.localName !== "h1" && st.display !== "contents" && r.height < 8) {
              hiddenSections.push(sec);
              findings.push({
                severity: "warn",
                category: "hidden-section",
                selector: describeEl(sec),
                message: `Sección colapsada (altura ${Math.round(r.height)}px)`
              });
            }
          }

          // 5) WCAG AA text contrast check with real alpha compositing (top 2 worst offenders)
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

          const lowContrast: Array<{ ratio: number; el: HTMLElement; text: string; min: number }> = [];
          for (const [el, text] of texts) {
            if (text.length < 3 || el.closest(":disabled,[aria-disabled=true]")) continue;
            const r = el.getBoundingClientRect();
            if (r.width < 8 || r.height < 8) continue;
            const st = getComputedStyle(el);
            const fg = parseRgba(st.webkitTextFillColor || st.color);
            if (!fg || !fg[3]) continue;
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
              category: "contrast",
              selector: describeEl(item.el),
              opacityTarget: owner && ink && (textContrast(item.el, ink, owner) ?? 0) >= item.min ? describeEl(owner) : undefined,
              suggestedColor: Math.max(black, white) < item.min ? undefined : black >= white ? "#000" : "#fff",
              message: `Contraste bajo (${Math.floor(item.ratio * 100) / 100}:1, mín ${item.min}:1) en "${item.text}"`
            });
          }

          // 6) Direct button/link/heading overlap check
          // A separate favourite toggle in the corner of a product photo
          // can be intentional. Require independent hit areas, a decoded
          // image, and no text covered by the toggle.
          const photoToggle = (card: HTMLElement, toggle: HTMLElement) => {
            if (!card.matches("button, a[href]") || !toggle.matches("button[aria-label][aria-pressed]") ||
                !toggle.getAttribute("aria-label")?.trim() || !/^(true|false)$/.test(toggle.getAttribute("aria-pressed")!) ||
                !toggle.querySelector("svg") || toggle.innerText.trim() || !card.innerText.trim() ||
                !card.parentElement?.matches("article, li") || card.parentElement !== toggle.parentElement ||
                card.matches(":disabled, [aria-disabled=true]") || toggle.matches(":disabled, [aria-disabled=true]")) return false;
            const style = getComputedStyle(toggle);
            if (style.position !== "absolute" || style.pointerEvents === "none" || getComputedStyle(card).pointerEvents === "none") return false;
            const imgs = card.querySelectorAll("img");
            if (imgs.length !== 1 || !imgs[0].naturalWidth || isHiddenAncestor(imgs[0])) return false;
            const image = imgs[0].getBoundingClientRect(), box = toggle.getBoundingClientRect();
            if (box.width > image.width / 3 || box.height > image.height / 2 ||
                box.left < image.left || box.top < image.top || box.right > image.right || box.bottom > image.bottom ||
                Math.min(box.left - image.left, image.right - box.right) > box.width ||
                Math.min(box.top - image.top, image.bottom - box.bottom) > box.height) return false;
            const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
            const range = document.createRange();
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
              if (!node.textContent?.trim()) continue;
              range.selectNodeContents(node);
              if (Array.from(range.getClientRects()).some(r => r.left < box.right && r.right > box.left &&
                  r.top < box.bottom && r.bottom > box.top)) return false;
            }
            const ordinary = card.nextElementSibling === toggle && style.zIndex === "auto" && getComputedStyle(card).zIndex === "auto";
            const hittable = (el: HTMLElement) => {
              const r = el.getBoundingClientRect(), x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2;
              return x >= 0 && y >= 0 && x < vw && y < vh ? el.contains(document.elementFromPoint(x, y)) : ordinary;
            };
            return hittable(toggle) && hittable(card);
          };
          let overlapCount = 0;
          const interactiveEls = Array.from(
            document.querySelectorAll<HTMLElement>("h1, h2, button, a")
          )
            .filter((el) => {
              if (isHiddenAncestor(el)) return false;
              const r = el.getBoundingClientRect();
              return r.width >= 24 && r.height >= 16;
            })
            .slice(0, 80);
          for (let i = 0; i < interactiveEls.length && overlapCount < 2; i++) {
            const a = interactiveEls[i];
            const ra = a.getBoundingClientRect();
            for (let j = i + 1; j < interactiveEls.length && overlapCount < 2; j++) {
              const b = interactiveEls[j];
              if (a.contains(b) || b.contains(a)) continue;
              const rb = b.getBoundingClientRect();
              const ix = Math.max(0, Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left));
              const iy = Math.max(0, Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top));
              const interArea = ix * iy;
              if (interArea <= 0) continue;
              const minArea = Math.min(ra.width * ra.height, rb.width * rb.height);
              if (minArea > 0 && interArea / minArea > 0.3) {
                const sa = getComputedStyle(a);
                const sb = getComputedStyle(b);
                if (
                  sa.position === "fixed" ||
                  sb.position === "fixed" ||
                  sa.position === "sticky" ||
                  sb.position === "sticky"
                ) {
                  continue;
                }
                if (photoToggle(a, b) || photoToggle(b, a)) continue;
                overlapCount++;
                findings.push({
                  severity: "warn",
                  category: "overlap",
                  selector: describeEl(a),
                  message: `Solapamiento con ${describeEl(b)} entre "${(a.innerText || "").trim().slice(0, 24)}" y "${(b.innerText || "").trim().slice(0, 24)}"`
                });
              }
            }
          }

          // 7) Above-the-fold sanity checks on HD 720p and Mobile (zero false positives)
          if (doCheckFold) {
            const h1 = Array.from(document.querySelectorAll<HTMLElement>("h1")).find(
              (el) => !isHiddenAncestor(el) && el.getBoundingClientRect().height > 12
            );
            if (h1) {
              const r = h1.getBoundingClientRect();
              if (r.top >= 0 && r.top < vh && r.bottom > vh + 2) {
                findings.push({
                  severity: "warn",
                  category: "clipping",
                  selector: describeEl(h1),
                  message: `Titular H1 cortado por el borde inferior del fold (${Math.round(r.bottom)}px > ${vh}px)`
                });
              }
            }
            const firstCta = Array.from(
              document.querySelectorAll<HTMLElement>("main button, main a[href], section button, section a[href]")
            ).find((el) => {
              if (isHiddenAncestor(el)) return false;
              const r = el.getBoundingClientRect();
              return r.width >= 64 && r.height >= 28 && r.top >= 60 && r.top < vh;
            });
            if (firstCta) {
              const r = firstCta.getBoundingClientRect();
              if (r.bottom > vh + 2 && r.top < vh - 4) {
                findings.push({
                  severity: "warn",
                  category: "clipping",
                  selector: describeEl(firstCta),
                  message: `CTA principal "${(firstCta.innerText || "").trim().slice(0, 28)}" queda partido en el borde del fold (${vh}px)`
                });
              }
            }
            const sectionCount = document.querySelectorAll("section").length;
            if (sectionCount <= 2 && scrollHeight > vh + 8 && scrollHeight <= vh + 88) {
              const main = document.querySelector("body > main");
              let verticalSpace;
              // Measure available padding on a normal-flow desktop layout.
              // Keep the warning, even when all the excess can be reclaimed.
              if (vw >= 960 && main && document.querySelectorAll("main").length === 1) {
                const style = getComputedStyle(main), bounds = main.getBoundingClientRect();
                const top = parseFloat(style.paddingTop), bottom = parseFloat(style.paddingBottom);
                const excess = scrollHeight - vh;
                if (style.writingMode === "horizontal-tb" && style.display === "grid" &&
                    style.position === "static" && style.transform === "none" && style.overflowY === "visible" &&
                    style.minHeight === "0px" && style.maxHeight === "none" && style.gridTemplateColumns.split(" ").length >= 2 &&
                    main.scrollHeight <= main.clientHeight + 1 && Math.abs(bounds.bottom + scrollY - scrollHeight) < 1 &&
                    top >= 16 && bottom >= 16 && top + bottom - excess >= 32) {
                  verticalSpace = { top, bottom, height: scrollHeight, excess };
                }
              }
              findings.push({
                severity: "warn",
                category: "overflow",
                selector: "body",
                verticalSpace,
                message: `Micro-scroll vertical innecesario (+${Math.round(scrollHeight - vh)}px sobre ${vh}px)`
              });
            }
          }

          // 8) 2K / 4K ultrawide sanity checks (works with <main> or fallback to <body>)
          if (isUltrawide) {
            for (const p of Array.from(document.querySelectorAll<HTMLElement>("p")).slice(0, 40)) {
              if (isHiddenAncestor(p)) continue;
              const text = (p.innerText || "").trim();
              if (text.length < 40) continue;
              const r = p.getBoundingClientRect();
              if (r.width > 1050) {
                findings.push({
                  severity: "warn",
                  category: "ultrawide",
                  selector: describeEl(p),
                  message: `Párrafo demasiado ancho en 2K/4K (${Math.round(r.width)}px; limita con max-w para legibilidad)`
                });
                break;
              }
            }
            const flowContainer =
              document.querySelector<HTMLElement>("main") ?? document.body;
            if (flowContainer) {
              const kids = Array.from(flowContainer.children).filter((c) => {
                const el = c as HTMLElement;
                if (el.tagName === "SCRIPT" || el.tagName === "STYLE") return false;
                const st = getComputedStyle(el);
                return (
                  st.display !== "none" &&
                  st.position !== "absolute" &&
                  st.position !== "fixed" &&
                  el.getBoundingClientRect().height > 20
                );
              }) as HTMLElement[];
              for (let i = 0; i < kids.length - 1; i++) {
                const gap =
                  kids[i + 1].getBoundingClientRect().top - kids[i].getBoundingClientRect().bottom;
                if (gap > vh * 0.28) {
                  findings.push({
                    severity: "warn",
                    category: "ultrawide",
                    selector: describeEl(flowContainer),
                    message: `Hueco vertical excesivo en ${vw}×${vh} (${Math.round(gap)}px entre bloques principales)`
                  });
                  break;
                }
              }
            }
          }

          // A section hidden in just one layout deserves attention only when
          // substantial content is absent, not when it moves to another layout.
          const sections: Array<{ selector: string; absent: boolean; canReveal: boolean }> = [];
          if (compareSections) {
            const normalized = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
            let rendered: string | undefined;
            for (const section of Array.from(document.querySelectorAll<HTMLElement>("section[id]")).slice(0, 80)) {
              const heading = section.querySelector<HTMLElement>("h1,h2,h3");
              if (!heading || !section.querySelector("p,li") || controlled.has(section.id) ||
                  section.closest(conditional)) continue;
              const title = normalized(heading.textContent || "");
              if (title.length < 4 || normalized(section.textContent || "").length < 60) continue;
              const absent = isHiddenAncestor(section);
              if (absent) {
                rendered ??= normalized(document.body.innerText);
                if (rendered.includes(title)) continue;
                const paragraph = normalized(section.querySelector("p,li")?.textContent || "");
                if (paragraph.length > 24 && rendered.includes(paragraph)) continue;
              } else if (!heading.getClientRects().length || isHiddenAncestor(heading)) continue;
              const selector = "#" + CSS.escape(section.id);
              if (document.querySelectorAll(selector).length !== 1) continue;
              const st = getComputedStyle(section);
              const canReveal = st.display === (absent ? "none" : "block") && st.visibility === "visible" &&
                st.contentVisibility !== "hidden" && st.opacity === "1" && staticContent(section) &&
                (absent || heading.checkVisibility({ opacityProperty: true, visibilityProperty: true })) &&
                !!section.parentElement && !isHiddenAncestor(section.parentElement);
              sections.push({ selector, absent, canReveal });
            }
          }
          return { scrollWidth, scrollHeight, findings, sections };
        },
        { isUltrawide: vpW >= 2560, checkFold, compareSections }
      );

      for (const section of domAudit.sections) {
        const record = sectionsBySize.get(section.selector) ?? { visible: 0, absent: [] as string[], canReveal: true };
        record.canReveal &&= section.canReveal;
        if (section.absent) record.absent.push(vpLabel);
        else record.visible++;
        sectionsBySize.set(section.selector, record);
      }
      let newExclusiveCount = 0;
      for (const f of domAudit.findings) {
        const key = `${f.category}|${f.selector ?? ""}|${f.message.replace(/\d+/g, "#")}`;
        const existing = dedupFindings.get(key);
        if (existing) {
          if (existing.suggestedColor !== f.suggestedColor) delete existing.suggestedColor;
          if (existing.opacityTarget !== f.opacityTarget) delete existing.opacityTarget;
          if (existing.wrapTarget !== f.wrapTarget) delete existing.wrapTarget;
          if (existing.growTarget !== f.growTarget) delete existing.growTarget;
          if (existing.fitTarget !== f.fitTarget) delete existing.fitTarget;
          if (JSON.stringify(existing.verticalSpace) !== JSON.stringify(f.verticalSpace)) delete existing.verticalSpace;
          existing.viewports.add(vpLabel);
        } else {
          newExclusiveCount++;
          dedupFindings.set(key, { ...f, viewport: vpLabel, viewports: new Set([vpLabel]) });
        }
      }

      return {
        scrollWidth: domAudit.scrollWidth,
        scrollHeight: domAudit.scrollHeight,
        newExclusiveCount
      };
    };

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

    for (let idx = 0; idx < presets.length; idx++) {
      if (params.isCancelled?.()) break;
      const vp = presets[idx];
      if (idx > 0) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.evaluate(() => window.scrollTo(0, 0));
      }
      if (!await settleViewport(vp.label)) continue;
      const dims = await runDomAuditAtViewport(vp.label, vp.width, vp.height, Boolean(vp.checkFold));
      testedViewports.push(vp.label);
      if (idx === 0) {
        primaryScrollWidth = dims.scrollWidth;
        primaryScrollHeight = dims.scrollHeight;
      }

      if (auto) {
        const target=auto.target&&presets.some(v=>v.label.includes(auto.target!))?auto.target:undefined;
        if (screenshots.length < auto.budget && (target ? vp.label.includes(target) : idx === 0 || idx === 1)) {
          const focus=[...dedupFindings.values()].find(f=>f.viewports.has(vp.label)&&f.selector);
          const y=focus?.selector&&!auto.region ? await page.evaluate(sel=>{
            const r=document.querySelector(sel)?.getBoundingClientRect();
            return r?Math.max(0,Math.floor(r.top+scrollY)-120):0;
          },focus.selector).catch(()=>0):0;
          await captureBand(vp, y, Math.min(12000,Math.max(1,Math.max(dims.scrollHeight,vp.height)-y)));
        }
        if (multiDevice && !params.isCancelled?.() && idx === 0) {
          // Exercise focus and hover without activating links or submitting forms.
          const control = page.locator("button:visible:enabled, a[href]:visible, input:visible:enabled").first();
          if (await control.count()) {
            await control.hover({timeout:600}).catch(() => consoleErrors.push("Control inaccesible al puntero"));
            await control.focus({timeout:600}).catch(() => consoleErrors.push("Control sin foco"));
            await page.waitForTimeout(150);
            // Focus is an interaction sample of the same layout, not a separate size.
            await runDomAuditAtViewport(vp.label + " (foco)",vp.width,vp.height,false,false);
            await page.evaluate(() => { (document.activeElement as HTMLElement)?.blur?.(); window.scrollTo(0,0); });
            await page.mouse.move(0,0);
          }
        }
        continue;
      }
      // Smart capture: always capture primary orthogonal viewports, and auto-escalate Desktop/2K
      // ONLY when their DOM audit discovered a unique issue not already seen.
      const shouldCapture = vp.captureByDefault || dims.newExclusiveCount > 0;
      if (shouldCapture) {
        const capH = Math.max(300, Math.min(Math.max(dims.scrollHeight, vp.height), vp.maxCapH));
        await captureBand(vp, 0, capH);

        // Long landing coverage: capture 1 single bottom/footer band on HD 720p (or single-viewport mode)
        // ONLY when the page extends well beyond the top capture (> 2300px).
        if (
          (vp.id === "hd720" || !multiDevice) &&
          dims.scrollHeight > Math.max(vp.maxCapH + 300, 2300)
        ) {
          const bottomH = Math.min(1200, dims.scrollHeight - vp.maxCapH);
          const bottomY = Math.max(vp.maxCapH, dims.scrollHeight - bottomH);
          if (bottomH >= 240) {
            await captureBand(vp, bottomY, bottomH, "-bottom", " · Inferior/Footer");
          }
        }
      }
    }

    const allFindings: VisualReviewFinding[] = Array.from(dedupFindings.values()).map(
      ({ viewports, ...f }) => ({
        ...f,
        viewport: Array.from(viewports).join(", ")
      })
    );
    for (const [selector, record] of sectionsBySize) {
      if (record.visible && record.absent.length) allFindings.push({
        severity: "warn", category: "hidden-section", selector, viewport: record.absent.join(", "),
        revealTarget: record.canReveal && record.visible + record.absent.length === presets.length ? selector : undefined,
        message: "La sección desaparece en este tamaño. Comprueba si el contenido sigue disponible en una vista alternativa."
      });
    }
    allFindings.push(...pending);
    for (const msg of consoleErrors) {
      allFindings.push({ severity: "error", category: "console", message: `Error JS/Consola: ${msg}` });
    }
    for (const msg of networkErrors) {
      allFindings.push({ severity: "error", category: "network", message: `Recurso fallido: ${msg}` });
    }

    void pruneOldReviewCaptures(params.outDir, 35);
    resetSharedBrowserIdleTimer();

    return {
      url: params.url,
      viewportWidth: baseWidth,
      viewportHeight: baseHeight,
      scrollWidth: primaryScrollWidth,
      scrollHeight: primaryScrollHeight,
      durationMs: Date.now() - startedAt,
      testedViewports,
      incomplete: pending.length > 0 || testedViewports.length !== presets.length,
      screenshots,
      findings: allFindings.sort((a,b)=>Number(b.severity==="error")-Number(a.severity==="error"))
    };
  } finally {
    await context.close().catch(() => {});
  }
}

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

export async function closeCaptureBrowser() {
  if (sharedBrowserIdleTimer) clearTimeout(sharedBrowserIdleTimer);
  const browser = sharedBrowser;
  sharedBrowser = null;
  sharedBrowserPromise = null;
  await browser?.close();
}


// A low-resolution viewport, rendered separately from the interactive canvas.
export async function workspaceThumbnail(url: string, width: number, height: number, fullPage = false) {
  const browser = await acquireSharedBrowser();
  const context = await browser.newContext({
    viewport: { width: Math.min(3840, Math.round(width)), height: Math.min(2160, Math.round(height)) },
    deviceScaleFactor: 1
  });
  try {
    const page = await context.newPage();
    const viewport = page.viewportSize()!;
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 10000 });
    await page.waitForLoadState("networkidle", { timeout: 1200 }).catch(() => {});
    // Network idle can time out before a font swaps in. Reject a stalled capture
    // so the panel keeps its live preview instead of caching fallback glyphs.
    const waitForFonts = () => page.waitForFunction(async () => {
      await document.fonts.ready;
      if (Array.from(document.fonts).some(face => face.status === "error")) {
        throw Error("No se pudo cargar una fuente de la miniatura");
      }
      return true;
    }, undefined, { timeout: 2000 });
    await waitForFonts();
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
      await waitForFonts();
    }
    const session = await context.newCDPSession(page);
    const shot = await session.send("Page.captureScreenshot", {
      format: "webp", quality: 76, captureBeyondViewport: true,
      clip: { x: 0, y: 0, ...viewport, scale: Math.min(1, 768 / viewport.width, (fullPage ? 1600 : 640) / viewport.height) }
    });
    return { raw: "data:image/webp;base64," + shot.data, height: viewport.height };
  } finally {
    await context.close();
    resetSharedBrowserIdleTimer();
  }
}
