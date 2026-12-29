import { createShell } from "./shell.js";
import { renderIcons } from "./icons.js";
import { mountTypography } from "./typography.js";
import { mountFontMenus } from "./fontMenus.js";
import { mountSliders } from "./sliders.js";
import { mountBorders } from "./borders.js";
import { mountColors } from "./colors.js";
import { bindEditorEvents } from "./events.js";
import { error } from "./validation.js";

export function mountControls(
  host,
  sample,
  text,
  restore,
  save,
  cancel,
  initialStyle,
  frameFamilies,
) {
  // Fonts use measureText, colors use a single pixel. Fail before mounting
  // listeners if this browser cannot create a drawing context.
  const measure = document.createElement("canvas").getContext("2d");
  if (!measure) throw Error("No se pudieron medir los colores y las fuentes.");
  const shell = createShell(host);
  const { $, shadow, icon, component, bar, button, show } = shell;
  const { textEditor, resetText, fontWarning } = mountTypography(shell, sample, text, initialStyle);
  const colors = component(
    "paint",
    "Color",
    "palette",
    `
<div class="segment" id="targets"></div>
<div class="line" style="gap:15px"><div id="plane" role="slider" aria-label="Rueda de color" aria-valuemin="0" aria-valuemax="360" tabindex="0"><span id="point"></span></div>
<div class="stack"><div id="preview"></div><div id="swatches"></div><div class="line field">#<input id="hex" aria-label="HEX" spellcheck="false"></div></div></div>
<div class="line field">${icon("sun")}<div id="light"></div><output id="lum"></output></div>
<div class="line field">${icon("blend")}<div id="alpha"></div><output id="pct"></output></div>`,
  );
  const borders = component(
    "border",
    "Bordes",
    "square-dashed",
    `
<div class="line"><div class="segment grow" id="strokes"></div><button id="chip" title="Color del borde" aria-label="Color del borde"></button></div>
<div class="line field" title="Grosor">${icon("layers")}<div id="width"></div><input class="metric" id="px" aria-label="Grosor en píxeles" inputmode="decimal"></div>
<div id="shape" class="segment"></div><div class="line field" title="Radio">${icon("radius")}<div id="radius"></div><input class="metric" id="round" aria-label="Valor del radio"></div>
<div class="line"><div class="segment grow" id="corners"></div><button id="link">${icon("link2")}${icon("unlink")}</button></div>`,
  );
  bar.insertAdjacentHTML("beforeend", "<b></b>");
  button("Restablecer", "rotate-ccw", reset);
  button("Listo", "check", save).id = "apply";

  const { initBorders, ensureBorder } = mountBorders(shell, sample);
  mountSliders($);
  mountFontMenus(shell, measure, frameFamilies);
  const { target, resetColors } = mountColors(shell, sample, ensureBorder, measure);
  $("chip").onclick = () => {
    target("borderColor");
    show(colors);
  };

  function reset() {
    restore();
    shadow
      .querySelectorAll("[aria-invalid=true]")
      .forEach((field) => error(field, ""));
    resetText(initialStyle);
    initBorders(initialStyle);
    resetColors(initialStyle);
  }

  const events = bindEditorEvents(shell, [textEditor, colors, borders], save);
  button("Cancelar", "x", cancel);
  renderIcons(shadow);
  reset();
  shell.animateToolbar();
  return { ...events, fontWarning };
}
