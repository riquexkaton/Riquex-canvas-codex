import { contrastProbe } from "./contrast.js";
import { geometryProbe } from "./geometry.js";
import type { CDPSession, Page } from "playwright-core";
import { overlayFindings } from "./overlay.js";
import type { Unverified } from "./settle.js";
import type { VisualReviewFinding } from "@riquex/shared";
import { auditLayout } from "./layout.js";

export async function createViewportAudit(page: Page, cdp: CDPSession, count: number, pending: Unverified[]) {
  // Keep the probes in this page until its context closes. All rules read
  // the same layout synchronously, without replaying focus or hover.
  const [contrast, geometry] = await Promise.all([
    page.evaluateHandle(contrastProbe),
    page.evaluateHandle(geometryProbe)
  ]);
  const dedupFindings = new Map<string, VisualReviewFinding & { viewports: Set<string> }>();
  const sectionsBySize = new Map<string, { visible: number; absent: string[]; canReveal: boolean }>();
  const runDomAuditAtViewport = async (
    vpLabel: string,
    vpW: number,
    _vpH: number,
    checkFold: boolean,
    phase: "layout" | "focus" = "layout"
  ) => {
    const domAudit = await page.evaluate(auditLayout,
      { contrast, geometry, isUltrawide: vpW >= 2560, checkFold, compareSections: count > 1 && phase === "layout" }
    );

    // The extra focus pass has the same layout and no independent capture.
    if (domAudit.overlays.length && phase === "layout") {
      try {
        domAudit.findings.push(...await overlayFindings(page, cdp, domAudit.overlays));
      } catch {
        pending.push({ code: "contrast.unverified", category: "contrast", severity: "warn", status: "unverified",
          viewport: vpLabel, message: "No se pudo comprobar el contraste del texto sobre las imágenes." });
      }
    }
    for (const section of domAudit.sections) {
      const record = sectionsBySize.get(section.selector) ?? { visible: 0, absent: [] as string[], canReveal: true };
      record.canReveal &&= section.canReveal;
      if (section.absent) record.absent.push(vpLabel);
      else record.visible++;
      sectionsBySize.set(section.selector, record);
    }
    let newExclusiveCount = 0;
    for (const f of domAudit.findings) {
      // A single heading can collide with two distinct controls at the same size.
      const key = JSON.stringify([f.category, f.selector, f.evidence?.target, f.code ?? f.message.replace(/\d+/g, "#")]);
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
  return { runDomAuditAtViewport, dedupFindings, sectionsBySize };
}
