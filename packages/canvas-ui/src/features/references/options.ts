import type { ReferenceCategory, ReferenceRegister, ReferenceDensity, ReferenceTone } from "@riquex/shared";
import type { CaelestiaSelectOption } from "../../components/CaelestiaSelect";

export type CategoryGroup =
  | "all"
  | "pages"
  | "hero"
  | "editorial"
  | "sections"
  | "conversion"
  | "product"
  | "chrome";

export type SubViewMode = "gallery" | "url" | "upload";

export const CATEGORY_GROUPS: Array<{
  id: CategoryGroup;
  label: string;
  subtitle: string;
  matches: ReferenceCategory[];
}> = [
  { id: "all", label: "Todas", subtitle: "Biblioteca completa", matches: [] },
  { id: "pages", label: "Páginas", subtitle: "Sitios y páginas completas", matches: ["full-page"] },
  { id: "hero", label: "Portadas", subtitle: "Sección inicial de una página", matches: ["hero"] },
  {
    id: "editorial",
    label: "Editorial",
    subtitle: "Índices y bloques de texto",
    matches: ["editorial-index"]
  },
  {
    id: "sections",
    label: "Secciones y tarjetas",
    subtitle: "Funciones y cuadrículas",
    matches: ["feature-band", "bento", "card-system"]
  },
  {
    id: "conversion",
    label: "Ventas y precios",
    subtitle: "Planes, testimonios y ofertas",
    matches: ["pricing", "social-proof", "cta"]
  },
  {
    id: "product",
    label: "Aplicaciones",
    subtitle: "Paneles, tablas y controles",
    matches: ["dashboard-shell", "data-table", "interactive-widget"]
  },
  {
    id: "chrome",
    label: "Navegación y otros",
    subtitle: "Navegación y pies de página",
    matches: ["navbar", "footer", "other"]
  }
];

export const CATEGORY_LABELS: Record<ReferenceCategory, string> = {
  "full-page": "Página completa",
  hero: "Portada",
  navbar: "Barra de navegación",
  "feature-band": "Funciones",
  bento: "Cuadrícula",
  "editorial-index": "Editorial",
  pricing: "Precios",
  "social-proof": "Testimonios",
  cta: "Llamada a la acción",
  footer: "Pie de página",
  "dashboard-shell": "Panel",
  "data-table": "Tabla",
  "card-system": "Tarjetas",
  "interactive-widget": "Control",
  other: "Otro"
};

const ALL_CATEGORIES = Object.keys(CATEGORY_LABELS) as ReferenceCategory[];

export const CATEGORY_OPTIONS: Array<CaelestiaSelectOption<ReferenceCategory>> = ALL_CATEGORIES.map(
  (c) => ({ value: c, label: CATEGORY_LABELS[c] })
);

export const SECTION_CATEGORY_OPTIONS: Array<CaelestiaSelectOption<ReferenceCategory>> =
  ALL_CATEGORIES.filter((c) => c !== "full-page").map((c) => ({
    value: c,
    label: CATEGORY_LABELS[c]
  }));

export const TONE_OPTIONS: Array<CaelestiaSelectOption<ReferenceTone>> = [
  { value: "dark", label: "Oscuro" },
  { value: "light", label: "Claro" },
  { value: "tinted", label: "Tintado" }
];

export const REGISTER_OPTIONS: Array<CaelestiaSelectOption<ReferenceRegister>> = [
  { value: "brand", label: "Marca o sitio web" },
  { value: "product", label: "Aplicación o producto" }
];

export const DENSITY_OPTIONS: Array<CaelestiaSelectOption<ReferenceDensity>> = [
  { value: "airy", label: "Airy" },
  { value: "balanced", label: "Balanced" },
  { value: "dense", label: "Dense" }
];
