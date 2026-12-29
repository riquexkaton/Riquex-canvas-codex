import type { ReferenceCategory } from "@riquex/shared";

export function sectionClassifier() {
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

  return classifySection;
}
