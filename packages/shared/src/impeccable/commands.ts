import * as z from "zod";

// ── On-Demand Impeccable Help & Commands (Optional, Outside Core) ──

export const ImpeccableCommandSchema = z.enum([
  "audit",
  "critique",
  "polish",
  "distill",
  "bolder",
  "quieter",
  "colorize",
  "typeset",
  "layout",
  "animate",
  "delight",
  "overdrive",
  "clarify",
  "adapt",
  "optimize",
  "harden",
  "onboard",
  "craft",
  "shape",
  "extract",
  "document",
  "variants",
  "fix-slop"
]);
export type ImpeccableCommand = z.infer<typeof ImpeccableCommandSchema>;

export interface ImpeccableCommandInfo {
  id: ImpeccableCommand;
  label: string;
  shortDesc: string;
  category: "evaluate" | "refine" | "enhance" | "fix" | "build";
  referenceFile: string;
}

// Frame menu and slash commands. The project-level document and extract stay in the schema only.
export const IMPECCABLE_COMMANDS: ImpeccableCommandInfo[] = [
  {
    id: "audit",
    label: "Auditar (Audit)",
    shortDesc: "Calidad técnica: accesibilidad WCAG, rendimiento, responsive y anti-slop (0–20)",
    category: "evaluate",
    referenceFile: "audit.md"
  },
  {
    id: "critique",
    label: "Criticar UX (Critique)",
    shortDesc: "Revisión de dirección de diseño: 10 heurísticas de Nielsen y carga cognitiva (0–40)",
    category: "evaluate",
    referenceFile: "critique.md"
  },
  {
    id: "fix-slop",
    label: "Detectar AI Slop",
    shortDesc: "Detecta clichés de IA (gradientes genéricos, cards repetidas, jerarquía débil y baja artesanía)",
    category: "evaluate",
    referenceFile: "audit.md"
  },
  {
    id: "polish",
    label: "Polish",
    shortDesc: "Pulido final: alineación óptica, ritmo, estados interactivos y micro-detalles",
    category: "refine",
    referenceFile: "polish.md"
  },
  {
    id: "distill",
    label: "Distill",
    shortDesc: "Simplificar a la esencia eliminando ruido visual y complejidad innecesaria",
    category: "refine",
    referenceFile: "distill.md"
  },
  {
    id: "bolder",
    label: "Bolder",
    shortDesc: "Más carácter e impacto visual para diseños tímidos o genéricos",
    category: "refine",
    referenceFile: "bolder.md"
  },
  {
    id: "quieter",
    label: "Quieter",
    shortDesc: "Bajar la intensidad visual para lograr una estética más sobria y calmada",
    category: "refine",
    referenceFile: "quieter.md"
  },
  {
    id: "typeset",
    label: "Typeset",
    shortDesc: "Mejorar jerarquía tipográfica, escala, pesos y legibilidad",
    category: "enhance",
    referenceFile: "typeset.md"
  },
  {
    id: "colorize",
    label: "Colorize",
    shortDesc: "Añadir color estratégico en OKLCH y mejorar contraste tonal",
    category: "enhance",
    referenceFile: "colorize.md"
  },
  {
    id: "layout",
    label: "Layout",
    shortDesc: "Corregir composición, espaciado, ritmo visual y jerarquía",
    category: "enhance",
    referenceFile: "layout.md"
  },
  {
    id: "animate",
    label: "Animate",
    shortDesc: "Añadir micro-interacciones y transiciones con intención",
    category: "enhance",
    referenceFile: "animate.md"
  },
  {
    id: "clarify",
    label: "Clarify",
    shortDesc: "Mejorar microcopy, botones, etiquetas y claridad de mensajes",
    category: "fix",
    referenceFile: "clarify.md"
  },
  {
    id: "adapt",
    label: "Adapt",
    shortDesc: "Adaptar diseño responsive para móvil, tablet y desktop",
    category: "fix",
    referenceFile: "adapt.md"
  },
  {
    id: "harden",
    label: "Harden",
    shortDesc: "Preparar para producción: desbordes de texto, estados de error y casos borde",
    category: "refine",
    referenceFile: "harden.md"
  },
  {
    id: "delight",
    label: "Delight",
    shortDesc: "Añadir personalidad y toques memorables a la interfaz",
    category: "enhance",
    referenceFile: "delight.md"
  },
  {
    id: "overdrive",
    label: "Overdrive",
    shortDesc: "Llevar la interfaz al límite con efectos y física extraordinarios",
    category: "enhance",
    referenceFile: "overdrive.md"
  },
  {
    id: "optimize",
    label: "Optimize",
    shortDesc: "Optimizar rendimiento de renderizado, animaciones y carga",
    category: "fix",
    referenceFile: "optimize.md"
  },
  {
    id: "onboard",
    label: "Onboard",
    shortDesc: "Diseñar empty states, bienvenida y flujos de primer uso",
    category: "refine",
    referenceFile: "onboard.md"
  },
  {
    id: "craft",
    label: "Craft",
    shortDesc: "Diseñar y construir una nueva vista de principio a fin con Impeccable",
    category: "build",
    referenceFile: "craft.md"
  },
  {
    id: "shape",
    label: "Shape",
    shortDesc: "Planificar UX/UI antes de escribir código",
    category: "build",
    referenceFile: "shape.md"
  },
  {
    id: "variants",
    label: "×3 Variantes",
    shortDesc: "Generar 3 variantes en el canvas explorando ejes ortogonales",
    category: "build",
    referenceFile: "live.md"
  }
];

export const IMPECCABLE_ELEMENT_CHIPS: Array<{ id: ImpeccableCommand; label: string }> = [
  { id: "polish", label: "Polish" },
  { id: "distill", label: "Distill" },
  { id: "bolder", label: "Bolder" },
  { id: "quieter", label: "Quieter" },
  { id: "typeset", label: "Typeset" },
  { id: "colorize", label: "Colorize" },
  { id: "layout", label: "Layout" },
  { id: "animate", label: "Animate" },
  { id: "clarify", label: "Clarify" }
];
