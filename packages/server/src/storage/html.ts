import crypto from "node:crypto";

export function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return base || `proto-${crypto.randomBytes(3).toString("hex")}`;
}

function decodeBasicEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export interface DetectedHtmlMeta {
  interactive?: boolean;
  viewport?: "desktop" | "tablet" | "mobile" | "custom";
  width?: number;
  height?: number;
  explicitTitle?: string;
  htmlTitle?: string;
}

function readMetaTagContent(head: string, name: string): string | null {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re1 = new RegExp(
    `<meta\\b[^>]*\\bname=["']${escaped}["'][^>]*\\bcontent=["']([^"']+)["'][^>]*>`,
    "i"
  );
  const m1 = head.match(re1);
  if (m1?.[1]) return m1[1].trim();
  const re2 = new RegExp(
    `<meta\\b[^>]*\\bcontent=["']([^"']+)["'][^>]*\\bname=["']${escaped}["'][^>]*>`,
    "i"
  );
  const m2 = head.match(re2);
  return m2?.[1] ? m2[1].trim() : null;
}

export function detectInteractiveFromHtml(html: string): boolean | undefined {
  const head = html.slice(0, 2500);
  if (
    /name=["']rq-interactive["'][^>]*content=["']false["']/i.test(head) ||
    /content=["']false["'][^>]*name=["']rq-interactive["']/i.test(head) ||
    /data-rq-interactive=["']false["']/i.test(head)
  ) {
    return false;
  }
  if (
    /name=["']rq-interactive["'][^>]*content=["']true["']/i.test(head) ||
    /content=["']true["'][^>]*name=["']rq-interactive["']/i.test(head) ||
    /data-rq-interactive=["']true["']/i.test(head)
  ) {
    return true;
  }
  return undefined;
}

export function detectPrototypeMetaFromHtml(html: string): DetectedHtmlMeta {
  const head = html.slice(0, 3000);
  const result: DetectedHtmlMeta = {};

  const interactive = detectInteractiveFromHtml(head);
  if (interactive !== undefined) result.interactive = interactive;

  const rawViewport =
    readMetaTagContent(head, "rq-viewport") ??
    head.match(/data-rq-viewport=["']([^"']+)["']/i)?.[1]?.trim() ??
    null;
  if (rawViewport) {
    const vp = rawViewport.toLowerCase();
    if (vp === "desktop" || vp === "tablet" || vp === "mobile" || vp === "custom") {
      result.viewport = vp;
    }
  }

  const rawWidth = readMetaTagContent(head, "rq-width");
  if (rawWidth) {
    const w = Number(rawWidth);
    if (Number.isFinite(w) && w >= 200 && w <= 2400) result.width = Math.round(w);
  }
  const rawHeight = readMetaTagContent(head, "rq-height");
  if (rawHeight) {
    const h = Number(rawHeight);
    if (Number.isFinite(h) && h >= 200 && h <= 2400) result.height = Math.round(h);
  }

  const explicitTitle = readMetaTagContent(head, "rq-title");
  if (explicitTitle) {
    const clean = decodeBasicEntities(explicitTitle).slice(0, 80);
    if (clean) result.explicitTitle = clean;
  }

  const titleMatch = head.match(/<title[^>]*>([^<]{1,120})<\/title>/i);
  if (titleMatch?.[1]) {
    const clean = decodeBasicEntities(titleMatch[1]).slice(0, 80);
    if (
      clean &&
      !/^(document|untitled|index|page|app|react app|vite app|nuevo dise[nñ]o)$/i.test(clean)
    ) {
      result.htmlTitle = clean;
    }
  }

  return result;
}
