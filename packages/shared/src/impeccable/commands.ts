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
    label: "Auditar el diseño",
    shortDesc: "Señala problemas de lectura, de carga o de uso en distintas pantallas.",
    category: "evaluate",
    referenceFile: "audit.md"
  },
  {
    id: "critique",
    label: "Pedir una opinión",
    shortDesc: "Te cuenta qué funciona bien, qué puede confundir y por dónde empezar a mejorar.",
    category: "evaluate",
    referenceFile: "critique.md"
  },
  {
    id: "fix-slop",
    label: "Detectar diseños repetitivos",
    shortDesc: "Señala las partes que parecen hechas con una plantilla, como una fila de tarjetas idénticas.",
    category: "evaluate",
    referenceFile: "audit.md"
  },
  {
    id: "polish",
    label: "Pulir los detalles",
    shortDesc: "Ajusta espacios, alinea elementos y mejora la respuesta de los botones.",
    category: "refine",
    referenceFile: "polish.md"
  },
  {
    id: "distill",
    label: "Simplificar la pantalla",
    shortDesc: "Quita adornos y repeticiones para que destaque lo importante.",
    category: "refine",
    referenceFile: "distill.md"
  },
  {
    id: "bolder",
    label: "Dar más fuerza al diseño",
    shortDesc: "Destaca los títulos y las acciones principales cuando todo se ve demasiado parecido.",
    category: "refine",
    referenceFile: "bolder.md"
  },
  {
    id: "quieter",
    label: "Suavizar el diseño",
    shortDesc: "Reduce los colores intensos y los efectos que distraen.",
    category: "refine",
    referenceFile: "quieter.md"
  },
  {
    id: "typeset",
    label: "Mejorar la lectura",
    shortDesc: "Ajusta el tamaño de la letra y el espacio entre líneas para que el texto se lea mejor.",
    category: "enhance",
    referenceFile: "typeset.md"
  },
  {
    id: "colorize",
    label: "Ajustar los colores",
    shortDesc: "Elige colores que combinen y ayuden a distinguir el texto del fondo.",
    category: "enhance",
    referenceFile: "colorize.md"
  },
  {
    id: "layout",
    label: "Ordenar el contenido",
    shortDesc: "Agrupa lo que va junto y mejora los márgenes y las distancias.",
    category: "enhance",
    referenceFile: "layout.md"
  },
  {
    id: "animate",
    label: "Añadir movimiento",
    shortDesc: "Anima acciones como abrir un menú o cambiar de pantalla.",
    category: "enhance",
    referenceFile: "animate.md"
  },
  {
    id: "clarify",
    label: "Aclarar los textos",
    shortDesc: "Reescribe botones, instrucciones y avisos para que se entienda qué hacer.",
    category: "fix",
    referenceFile: "clarify.md"
  },
  {
    id: "adapt",
    label: "Adaptar a otras pantallas",
    shortDesc: "Ajusta el diseño para que se vea bien en móvil, tableta y computadora.",
    category: "fix",
    referenceFile: "adapt.md"
  },
  {
    id: "harden",
    label: "Resolver casos difíciles",
    shortDesc: "Ajusta la pantalla para textos largos, datos que faltan o errores.",
    category: "refine",
    referenceFile: "harden.md"
  },
  {
    id: "delight",
    label: "Dar un toque personal",
    shortDesc: "Añade pequeños detalles, como una reacción al completar una tarea.",
    category: "enhance",
    referenceFile: "delight.md"
  },
  {
    id: "overdrive",
    label: "Crear efectos llamativos",
    shortDesc: "Prueba movimientos y efectos más elaborados para destacar una parte del diseño.",
    category: "enhance",
    referenceFile: "overdrive.md"
  },
  {
    id: "optimize",
    label: "Mejorar la velocidad",
    shortDesc: "Busca que la página cargue más rápido y las animaciones se vean fluidas.",
    category: "fix",
    referenceFile: "optimize.md"
  },
  {
    id: "onboard",
    label: "Guiar el primer uso",
    shortDesc: "Explica cómo empezar cuando alguien abre la app por primera vez o aún no tiene contenido.",
    category: "refine",
    referenceFile: "onboard.md"
  },
  {
    id: "craft",
    label: "Crear una pantalla",
    shortDesc: "Diseña una nueva pantalla a partir de tu idea.",
    category: "build",
    referenceFile: "craft.md"
  },
  {
    id: "shape",
    label: "Planear una pantalla",
    shortDesc: "Propone qué incluir y cómo organizarlo antes de crear el diseño.",
    category: "build",
    referenceFile: "shape.md"
  },
  {
    id: "variants",
    label: "Comparar tres versiones",
    shortDesc: "Crea tres alternativas del diseño para que puedas compararlas en el lienzo.",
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
