import {
  DesignReferenceEntry,
  PageDesignTokens
} from "@riquex/shared";

export function normalizeSearchText(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function slugify(input: string, maxLen = 40): string {
  return (
    normalizeSearchText(input)
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, maxLen) || "ref"
  );
}

export function buildNotesMarkdown(
  entry: DesignReferenceEntry,
  designTokens?: PageDesignTokens | null
): string {
  const lines: Array<string | null> = [
    `# ${entry.title}`,
    ``,
    `- **Fuente:** ${entry.sourceHostname}${entry.sourceUrl ? ` (${entry.sourceUrl})` : ""}`,
    `- **Categoría:** \`${entry.category}\` · **Registro:** \`${entry.register}\` · **Tono:** \`${entry.tone}\` · **Densidad:** \`${entry.density}\` · **Curación:** \`${entry.curatedBy}\``,
    entry.industries.length > 0 ? `- **Industrias:** ${entry.industries.join(", ")}` : null,
    entry.tags.length > 0 ? `- **Tags:** ${entry.tags.join(", ")}` : null,
    ``,
    `## Anatomía estructural`,
    entry.layoutAnatomy,
    ``,
    `## Por qué funciona (Dirección de Arte)`,
    ...(entry.whyItWorks.length > 0
      ? entry.whyItWorks.map((w) => `- ${w}`)
      : [`- Composición capturada para referencia visual y estructural`]),
    ...(entry.avoidCopying.length > 0
      ? [``, `## Qué NO copiar literalmente`, ...entry.avoidCopying.map((a) => `- ${a}`)]
      : []),
    ...(entry.userNotes ? [``, `## Notas del curador`, entry.userNotes] : []),
    ``,
    `## Métricas computadas del DOM`,
    `- Dimensiones: ${entry.metrics.width}×${entry.metrics.height}px (paddingY: ${entry.metrics.paddingY}px, paddingX: ${entry.metrics.paddingX}px, maxWidth: ${entry.metrics.maxWidth})`,
    `- Layout: \`${entry.metrics.layoutType}\`${entry.metrics.gridColumns ? ` · cols: \`${entry.metrics.gridColumns}\`` : ""}${entry.metrics.gap ? ` · gap: \`${entry.metrics.gap}\`` : ""}`,
    `- Tipografía: ${entry.metrics.fontFamilies.join(", ") || "N/A"} (H: ${entry.metrics.headingPx ?? "?"}px${entry.metrics.headingWeight ? `/${entry.metrics.headingWeight}` : ""} · Body: ${entry.metrics.bodyPx ?? "?"}px${entry.metrics.eyebrowFont ? ` · Mono/Eyebrow: ${entry.metrics.eyebrowFont} ${entry.metrics.eyebrowPx ?? ""}px` : ""})`,
    entry.metrics.googleFontsUrls.length > 0
      ? `- Google Fonts: ${entry.metrics.googleFontsUrls.join(" | ")}`
      : null,
    `- Colores: bg \`${entry.metrics.backgroundColor || "n/a"}\` · ink \`${entry.metrics.textColor || "n/a"}\`${entry.metrics.mutedTextColor ? ` · muted \`${entry.metrics.mutedTextColor}\`` : ""}${entry.metrics.accentColor ? ` · accent \`${entry.metrics.accentColor}\`` : ""}${entry.metrics.borderColor ? ` · border \`${entry.metrics.borderColor}\`` : ""} · radius \`${entry.metrics.borderRadius}\``
  ];

  if (designTokens && designTokens.sectionsOutline.length > 0) {
    lines.push(
      ``,
      `## Mapa de secciones de la página (${designTokens.sectionsOutline.length})`,
      ...designTokens.sectionsOutline.map(
        (s, idx) =>
          `${idx + 1}. **${s.title}** (\`${s.category}\` · ${s.tone} · ${s.layoutType} · ${s.height}px)${s.headingText ? ` — "${s.headingText.slice(0, 70)}"` : ""}`
      )
    );
  }

  return lines.filter((line): line is string => line !== null).join("\n") + "\n";
}
