import fsp from "node:fs/promises";
import type { VisualReviewFinding, VisualReviewReport } from "@riquex/shared";
import { acquireSharedBrowser, closeOnAbort, resetSharedBrowserIdleTimer } from "../session.js";
import { pruneOldReviewCaptures } from "../../storage/captures.js";
import { viewportPlan, type PreviewOptions } from "./viewports.js";
import { triggerReveals, viewportReadiness, type Unverified } from "./settle.js";
import { createViewportAudit } from "./measure.js";
import { createBandCapture } from "./screenshots.js";

export async function inspectLocalPreview(params: PreviewOptions): Promise<VisualReviewReport & { incomplete?: boolean }> {
  const { signal } = params;
  signal?.throwIfAborted();
  const startedAt = Date.now();
  const {presets, baseWidth, baseHeight, multiDevice, auto} = viewportPlan(params);
  await fsp.mkdir(params.outDir, { recursive: true });
  const browser = await acquireSharedBrowser();
  signal?.throwIfAborted();
  const firstVp = presets[0];
  const context = await browser.newContext({
    viewport: { width: firstVp.width, height: firstVp.height },
    deviceScaleFactor: 1
  });

  const close = closeOnAbort(context, signal);
  const consoleErrors: string[] = [];
  const networkErrors: string[] = [];
  const testedViewports: string[] = [];
  const pending: Unverified[] = [];

  try {
    signal?.throwIfAborted();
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

    const settleViewport = viewportReadiness(page, pending);
    await triggerReveals(page, params);
    const screenshots: VisualReviewReport["screenshots"] = [];
    const { runDomAuditAtViewport, dedupFindings, sectionsBySize } = await createViewportAudit(page, cdp, presets.length, pending);
    const captureBand = createBandCapture(page, cdp, params, screenshots);
    let primaryScrollWidth = baseWidth;
    let primaryScrollHeight = baseHeight;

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
            await runDomAuditAtViewport(vp.label + " (foco)",vp.width,vp.height,false,"focus");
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
        severity: "warn", category: "hidden-section", code: "layout.section.absent", selector, viewport: record.absent.join(", "),
        revealTarget: record.canReveal && record.visible + record.absent.length === presets.length ? selector : undefined,
        message: "La sección desaparece en este tamaño. Comprueba si el contenido sigue disponible en una vista alternativa."
      });
    }
    allFindings.push(...pending);
    for (const msg of consoleErrors) {
      allFindings.push({ severity: "error", category: "console", code: "browser.console", evidence: {error: msg}, message: `Error JS/Consola: ${msg}` });
    }
    for (const msg of networkErrors) {
      allFindings.push({ severity: "error", category: "network", code: "browser.network", evidence: {target: msg}, message: `Recurso fallido: ${msg}` });
    }

    signal?.throwIfAborted();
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
  } catch (error) {
    signal?.throwIfAborted();
    throw error;
  } finally {
    await close().catch(() => {});
  }
}
