import {
  CuratedReferenceMatch,
  DesignReferenceEntry,
  ReferenceCategory,
  ReferenceRegister,
  ReferenceTone,
  SearchReferencesInput
} from "@riquex/shared";
import { normalizeSearchText } from "./notes.js";

const STOPWORDS = new Set([
  // Spanish common words & generic prompt verbs/nouns
  "para", "con", "sin", "por", "del", "las", "los", "una", "uno", "unos", "unas",
  "que", "como", "esta", "este", "esto", "estos", "estas", "ese", "esa", "esos",
  "esas", "sobre", "entre", "hacia", "desde", "hasta", "pero", "mas", "muy",
  "tambien", "solo", "todo", "toda", "todos", "todas", "cada", "otro", "otra",
  "otros", "otras", "donde", "cuando", "porque", "aunque", "tiene", "tienen",
  "puede", "pueden", "debe", "deben", "hace", "hacer", "haz", "hazme", "crea",
  "creame", "disena", "disename", "genera", "generame", "quiero", "necesito",
  "usa", "usando", "usar", "estilo", "diseno", "pagina", "web", "vista", "frame",
  "pantalla", "seccion", "bloque", "moderno", "moderna", "limpio", "limpia",
  "simple", "bonito", "bonita", "buen", "buena", "bien", "tipo", "aqui", "asi",
  // English stopwords & generic prompt words
  "the", "and", "for", "with", "without", "from", "that", "this", "these", "those",
  "into", "onto", "your", "our", "their", "have", "has", "had", "are", "was",
  "were", "will", "would", "should", "could", "can", "make", "create", "design",
  "build", "generate", "want", "need", "use", "using", "page", "section", "screen",
  "view", "layout", "style", "modern", "clean", "simple", "nice", "good", "best",
  "like", "about", "more", "very", "just", "some", "also", "only"
]);

const CATEGORY_HINTS: Array<{ category: ReferenceCategory; pattern: RegExp }> = [
  { category: "hero", pattern: /\b(hero|portada|above[\s-]the[\s-]fold|apertura)\b/i },
  { category: "navbar", pattern: /\b(navbar|nav|navegaci[oó]n|header|men[uú]\s+superior)\b/i },
  { category: "pricing", pattern: /\b(pricing|precios|planes|tarifas|suscripci[oó]n)\b/i },
  { category: "footer", pattern: /\b(footer|pie\s+de\s+p[aá]gina)\b/i },
  { category: "bento", pattern: /\b(bento|bento[\s-]grid)\b/i },
  {
    category: "editorial-index",
    pattern: /\b(editorial|manifiesto|manifesto|[ií]ndice|acorde[oó]n|archivo|archive|swiss)\b/i
  },
  {
    category: "social-proof",
    pattern: /\b(testimonios|testimonials|reviews|rese[nñ]as|social[\s-]proof|clientes|logos)\b/i
  },
  { category: "cta", pattern: /\b(cta|call[\s-]to[\s-]action|contacto|contact|cierre)\b/i },
  {
    category: "dashboard-shell",
    pattern: /\b(dashboard|panel|anal[ií]ticas|analytics|admin|workspace|crm|erp|kpi)\b/i
  },
  { category: "data-table", pattern: /\b(tabla|table|listado|datagrid|crud|registros)\b/i },
  { category: "card-system", pattern: /\b(cards|tarjetas|cat[aá]logo|catalog|marketplace|grid\s+de\s+productos)\b/i },
  { category: "interactive-widget", pattern: /\b(widget|calculadora|simulador|stepper|wizard)\b/i },
  { category: "full-page", pattern: /\b(landing\s+completa|p[aá]gina\s+completa|sitio\s+completo|full[\s-]page|web\s+completa)\b/i }
];

function inferPromptSignals(promptNorm: string): {
  tone: ReferenceTone | null;
  register: ReferenceRegister | null;
  categories: ReferenceCategory[];
  meaningfulTokens: string[];
} {
  let tone: ReferenceTone | null = null;
  if (/\b(oscur[oa]s?|dark|negro|black|nocturn[oa]|obsidian|midnight|modo\s+oscuro)\b/i.test(promptNorm)) {
    tone = "dark";
  } else if (
    /\b(clar[oa]s?|light|blanc[oa]|white|papel|paper|modo\s+claro|minimal\s+claro|limpio\s+claro)\b/i.test(
      promptNorm
    )
  ) {
    tone = "light";
  } else if (/\b(tintad[oa]|tinted|pastel|crema|beige|marfil|warm|calid[oa])\b/i.test(promptNorm)) {
    tone = "tinted";
  }

  let register: ReferenceRegister | null = null;
  const productHit =
    /\b(dashboard|panel|admin|saas|crm|erp|analiticas|analytics|tabla|table|workspace|backoffice|kanban|inbox|calendario|calendar|inventario|facturacion|clinica|hospital|app\s+interna|herramienta|plataforma)\b/i.test(
      promptNorm
    );
  const brandHit =
    /\b(landing|hero|portafolio|portfolio|agencia|agency|estudio|studio|manifiesto|showcase|editorial|arquitectura|fotografia|restaurante|marca|brand)\b/i.test(
      promptNorm
    );
  if (productHit && !brandHit) register = "product";
  else if (brandHit && !productHit) register = "brand";

  const categories = CATEGORY_HINTS.filter((h) => h.pattern.test(promptNorm)).map(
    (h) => h.category
  );

  const meaningfulTokens = Array.from(
    new Set(
      promptNorm
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 3 && !STOPWORDS.has(w))
    )
  );

  return { tone, register, categories, meaningfulTokens };
}

function toMatch(
  entry: DesignReferenceEntry,
  score: number,
  reasons: string[]
): CuratedReferenceMatch {
  return {
    id: entry.id,
    title: entry.title,
    sourceHostname: entry.sourceHostname,
    sourceUrl: entry.sourceUrl,
    category: entry.category,
    register: entry.register,
    tone: entry.tone,
    density: entry.density,
    curatedBy: entry.curatedBy,
    industries: entry.industries,
    tags: entry.tags,
    layoutAnatomy: entry.layoutAnatomy,
    whyItWorks: entry.whyItWorks,
    avoidCopying: entry.avoidCopying,
    metrics: entry.metrics,
    desktopImagePath: entry.desktopImagePath,
    notesFile: entry.notesFile,
    skeletonHtmlPath: entry.skeletonHtmlPath,
    designTokensPath: entry.designTokensPath,
    sectionImagePaths: entry.sectionImagePaths,
    matchScore: score,
    matchReasons: reasons
  };
}

export function searchReferences(entries: DesignReferenceEntry[], input: SearchReferencesInput): CuratedReferenceMatch[] {
  if (entries.length === 0) return [];

  const queryTokens = input.query
    ? normalizeSearchText(input.query)
        .split(/\s+/)
        .filter((t) => t.length >= 2)
    : [];
  const industryNeedle = input.industry ? normalizeSearchText(input.industry) : null;
  const tagNeedle = input.tag ? normalizeSearchText(input.tag) : null;

  const scored: CuratedReferenceMatch[] = [];

  for (const entry of entries) {
    if (input.category && entry.category !== input.category) continue;
    if (input.register && entry.register !== input.register) continue;
    if (input.tone && entry.tone !== input.tone) continue;
    if (
      industryNeedle &&
      !entry.industries.some((i) => normalizeSearchText(i).includes(industryNeedle))
    ) {
      continue;
    }
    if (tagNeedle && !entry.tags.some((t) => normalizeSearchText(t).includes(tagNeedle))) {
      continue;
    }

    let score = 10;
    const reasons: string[] = [];

    if (input.category) reasons.push(`categoría:${entry.category}`);
    if (input.register) reasons.push(`registro:${entry.register}`);
    if (input.tone) reasons.push(`tono:${entry.tone}`);

    if (queryTokens.length > 0) {
      const haystack = normalizeSearchText(
        [
          entry.title,
          entry.sourceHostname,
          entry.category,
          entry.layoutAnatomy,
          entry.industries.join(" "),
          entry.tags.join(" "),
          entry.whyItWorks.join(" "),
          entry.userNotes
        ].join(" ")
      );
      let hits = 0;
      for (const token of queryTokens) {
        if (haystack.includes(token)) {
          hits++;
          score += 8;
        }
      }
      if (hits === 0) continue;
      reasons.push(`${hits}/${queryTokens.length} términos coinciden`);
    }

    scored.push(toMatch(entry, score, reasons));
  }

  scored.sort((a, b) => b.matchScore - a.matchScore);
  return scored.slice(0, input.limit);
}

/**
 * Weighted, stopword-free prompt matching:
 * - Pinned references ALWAYS win and are never silently dropped (up to 3).
 * - Automatic matching requires genuine signal alignment (category/tone/register/tags)
 *   with a strict threshold (>= 18) and penalizes tone/register mismatches.
 */
export function matchForPrompt(entries: DesignReferenceEntry[], params: {
  prompt: string;
  pinnedReferenceIds?: string[];
  onlyPinned?: boolean;
  limit?: number;
}): CuratedReferenceMatch[] {
  if (entries.length === 0) return [];

  const pinnedList = (params.pinnedReferenceIds ?? []).slice(0, 3);
  const pinnedSet = new Set(pinnedList);
  const effectiveLimit = Math.max(params.limit ?? 2, pinnedSet.size);
  if (params.onlyPinned && pinnedSet.size === 0) return [];

  const promptNorm = normalizeSearchText(params.prompt);
  const signals = inferPromptSignals(promptNorm);

  const scored: CuratedReferenceMatch[] = [];

  for (const entry of entries) {
    const isPinned = pinnedSet.has(entry.id);
    if (params.onlyPinned && !isPinned) continue;

    let score = 0;
    const reasons: string[] = [];

    if (isPinned) {
      score += 200;
      reasons.push("fijada por el usuario");
    } else {
      // Explicit category match
      if (signals.categories.includes(entry.category)) {
        score += 24;
        reasons.push(`categoría:${entry.category}`);
      }

      // Tone alignment / conflict penalty
      if (signals.tone) {
        if (entry.tone === signals.tone) {
          score += 18;
          reasons.push(`tono:${entry.tone}`);
        } else {
          score -= 22;
        }
      }

      // Register alignment / conflict penalty
      if (signals.register) {
        if (entry.register === signals.register) {
          score += 14;
          reasons.push(`registro:${entry.register}`);
        } else {
          score -= 16;
        }
      }

      // Weighted field token matching (stopwords excluded)
      const structuredBlob = normalizeSearchText(
        [...entry.tags, ...entry.industries, entry.sourceHostname].join(" ")
      );
      const titleBlob = normalizeSearchText(entry.title);
      const proseBlob = normalizeSearchText(
        [entry.layoutAnatomy, ...entry.whyItWorks, entry.userNotes].join(" ")
      );

      let structuredHits = 0;
      let titleHits = 0;
      let proseHits = 0;
      for (const token of signals.meaningfulTokens) {
        if (structuredBlob.includes(token)) structuredHits++;
        else if (titleBlob.includes(token)) titleHits++;
        else if (proseBlob.includes(token)) proseHits++;
      }

      if (structuredHits > 0) {
        score += Math.min(structuredHits * 12, 30);
        reasons.push(`tags/industria (${structuredHits})`);
      }
      if (titleHits > 0) {
        score += Math.min(titleHits * 8, 16);
        reasons.push(`título (${titleHits})`);
      }
      if (proseHits > 0) {
        score += Math.min(proseHits * 3, 12);
      }

      if (entry.usageCount > 0) {
        score -= Math.min(entry.usageCount * 2, 10);
      }
    }

    if (isPinned || score >= 18) {
      scored.push(toMatch(entry, score, reasons));
    }
  }

  scored.sort((a, b) => b.matchScore - a.matchScore);

  const selected: CuratedReferenceMatch[] = [];
  const seenCategories = new Set<ReferenceCategory>();
  for (const cand of scored) {
    if (selected.length >= effectiveLimit) break;
    const isPinned = pinnedSet.has(cand.id);
    if (!isPinned && seenCategories.has(cand.category) && scored.length > effectiveLimit) {
      continue;
    }
    selected.push(cand);
    seenCategories.add(cand.category);
  }

  return selected;
}
