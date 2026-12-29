import type { VisualReviewFinding } from "@riquex/shared";

interface GeometryInput {
  findings: VisualReviewFinding[];
  vw: number;
  vh: number;
  scrollHeight: number;
  doCheckFold: boolean;
  isUltrawide: boolean;
  describeEl: (el: Element) => string;
  isHiddenAncestor: (el: HTMLElement) => boolean;
}

export function geometryProbe() {
  return ({findings, vw, vh, scrollHeight, doCheckFold, isUltrawide, describeEl, isHiddenAncestor}: GeometryInput) => {
    // Direct button/link/heading overlap check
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
          const target = describeEl(b);
          findings.push({
            severity: "warn",
            category: "overlap", code: "layout.overlap",
            selector: describeEl(a), evidence: { target },
            message: `Solapamiento con ${target} entre "${(a.innerText || "").trim().slice(0, 24)}" y "${(b.innerText || "").trim().slice(0, 24)}"`
          });
        }
      }
    }

    // Above-the-fold sanity checks on HD 720p and Mobile (zero false positives)
    if (doCheckFold) {
      const h1 = Array.from(document.querySelectorAll<HTMLElement>("h1")).find(
        (el) => !isHiddenAncestor(el) && el.getBoundingClientRect().height > 12
      );
      if (h1) {
        const r = h1.getBoundingClientRect();
        if (r.top >= 0 && r.top < vh && r.bottom > vh + 2) {
          findings.push({
            severity: "warn",
            category: "clipping", code: "layout.fold.heading",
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
            category: "clipping", code: "layout.fold.cta",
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
          category: "overflow", code: "layout.fold.overflow",
          selector: "body",
          verticalSpace,
          message: `Micro-scroll vertical innecesario (+${Math.round(scrollHeight - vh)}px sobre ${vh}px)`
        });
      }
    }

    // 2K / 4K ultrawide sanity checks (works with <main> or fallback to <body>)
    if (isUltrawide) {
      for (const p of Array.from(document.querySelectorAll<HTMLElement>("p")).slice(0, 40)) {
        if (isHiddenAncestor(p)) continue;
        const text = (p.innerText || "").trim();
        if (text.length < 40) continue;
        const r = p.getBoundingClientRect();
        if (r.width > 1050) {
          findings.push({
            severity: "warn",
            category: "ultrawide", code: "layout.ultrawide.line",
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
              category: "ultrawide", code: "layout.ultrawide.gap",
              selector: describeEl(flowContainer),
              message: `Hueco vertical excesivo en ${vw}×${vh} (${Math.round(gap)}px entre bloques principales)`
            });
            break;
          }
        }
      }
    }
  };
}
