import type { contrastProbe } from "./contrast.js";
import type { geometryProbe } from "./geometry.js";
import type { VisualReviewFinding } from "@riquex/shared";

// Serialized as a browser function. No references to server state.
export function auditLayout({contrast, geometry, isUltrawide, checkFold: doCheckFold, compareSections}: {
  contrast: ReturnType<typeof contrastProbe>;
  geometry: ReturnType<typeof geometryProbe>;
  isUltrawide: boolean;
  checkFold: boolean;
  compareSections: boolean;
}) {
  const findings: VisualReviewFinding[] = [];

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
      category: "overflow", code: "layout.overflow.horizontal",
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
          category: "broken-media", code: "media.image.broken",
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
            category: "broken-media", code: "media.image.distorted",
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
      category: "broken-media", code: "media.icons.missing",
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
        category: "clipping", code: "layout.text.clipped",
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
        category: "hidden-section", code: "layout.section.transparent",
        selector: describeEl(sec),
        opacityTarget: owner ? describeEl(owner) : undefined,
        message: `Sección invisible (opacity: ${opacity.toFixed(2)}) con contenido textual`
      });
    } else if (textLen > 12 && sec.localName !== "h1" && st.display !== "contents" && r.height < 8) {
      hiddenSections.push(sec);
      findings.push({
        severity: "warn",
        category: "hidden-section", code: "layout.section.collapsed",
        selector: describeEl(sec),
        message: `Sección colapsada (altura ${Math.round(r.height)}px)`
      });
    }
  }

  const overlays = contrast({ findings, texts, entering, describeEl, opacityOwner });
  geometry({ findings, vw, vh, scrollHeight, doCheckFold, isUltrawide, describeEl, isHiddenAncestor });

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
  return { scrollWidth, scrollHeight, findings, sections, overlays };
}
