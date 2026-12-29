import { sectionElements } from "./elements.js";
import { sectionClassifier } from "./classify.js";
import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import type { ExtractedSectionCandidate, ExtractUrlInput, PageDesignTokens, UrlExtractionResult } from "@riquex/shared";
import { normalizePosix } from "../../storage/paths.js";
import { launchBrowser } from "../launch.js";
import { loadSource } from "./navigation.js";
import { readSections } from "./sections.js";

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

    await loadSource(page, input);
    const [tools, classifySection] = await Promise.all([
      page.evaluateHandle(sectionElements),
      page.evaluateHandle(sectionClassifier)
    ]);
    const rawPage = await page.evaluate(readSections, {
      tools, classifySection,
      maxSections: input.maxSections,
      customSelector: input.selector?.trim() || ""
    });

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
