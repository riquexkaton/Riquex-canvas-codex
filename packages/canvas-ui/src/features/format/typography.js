import { error, validSize } from "./validation.js";

export function mountTypography(shell, sample, text, initialStyle) {
  const { $, component, icon, button, segments, choose } = shell;
  const textEditor = component(
    "text",
    "Texto",
    "type",
    `
<div class="line field">${icon("text-cursor-input")}<input id="content" aria-label="Contenido" placeholder="Texto" ></div>
<div class="line"><div class="menu grow" id="family"></div>
<div class="line" id="sizes"><input id="size" inputmode="decimal"  aria-label="Tamaño"></div></div>
<div id="font-warning" role="status" hidden></div>
<div class="line"><div class="segment grow" id="format"></div><div class="segment grow" id="align"></div></div>
<div class="menu" id="weight"></div>`,
  );
  $("content").oninput = (e) => (text.data = e.target.value);

  const setType = (prop, value) =>
    sample.style.setProperty(prop, value, "important");
  $("family").onchange = (e) =>
    setType("font-family", JSON.stringify(e.target.value));
  const size = $("size");
  const numericSize = () => Number(size.value.replace(",", "."));
  function showSize() {
    size.value = String(
      +parseFloat(sample.style.fontSize || initialStyle.fontSize).toFixed(2),
    );
  }
  size.oninput = () => {
    const n = numericSize();
    const ok = validSize(n);
    error(size, ok ? "" : "Tamaño válido de 1 a 999 px");
    if (ok) setType("font-size", n + "px");
  };
  size.onchange = () => {
    if (!size.hasAttribute("aria-invalid")) showSize();
  };
  size.onkeydown = (e) => {
    if (e.key === "Enter") size.blur();
    if (["ArrowUp", "ArrowDown"].includes(e.key)) {
      e.preventDefault();
      stepSize((e.key === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 10 : 1));
    }
  };
  function stepSize(d) {
    size.value = String(
      Math.min(
        999,
        Math.max(
          1,
          +((numericSize() || parseFloat(initialStyle.fontSize)) + d).toFixed(
            2,
          ),
        ),
      ),
    );
    size.oninput();
  }
  let normalWeight = "400";
  $("weight").onchange = () => {
    setType("font-weight", $("weight").value);
    if (+$("weight").value < 700) normalWeight = $("weight").value;
    $("format").firstChild.setAttribute(
      "aria-pressed",
      +$("weight").value >= 700,
    );
  };
  for (const [name, n, key] of [
    ["Negrita", "bold", "fontWeight"],
    ["Cursiva", "italic", "fontStyle"],
    ["Subrayado", "underline", "textDecoration"],
  ]) {
    const b = button(
      name,
      n,
      () => {
        const on = b.getAttribute("aria-pressed") !== "true";
        b.setAttribute("aria-pressed", on);
        if (key === "fontWeight") {
          $("weight").value = on ? "700" : normalWeight;
          $("weight").onchange();
        } else if (key === "fontStyle")
          setType("font-style", on ? "italic" : "normal");
        else {
          const lines = new Set(
            (
              sample.style.textDecorationLine || initialStyle.textDecorationLine
            ).split(" "),
          );
          lines.delete("none");
          if (on) lines.add("underline");
          else lines.delete("underline");
          setType(
            "text-decoration-line",
            Array.from(lines).join(" ") || "none",
          );
        }
      },
      $("format"),
    );
  }
  segments(
    "align",
    [
      ["Izquierda", "align-left", "left"],
      ["Centrar", "align-center", "center"],
      ["Derecha", "align-right", "right"],
    ],
    (v) => setType("text-align", v),
  );
  for (const d of [-1, 1]) {
    const b = button(
      d < 0 ? "Reducir" : "Aumentar",
      d < 0 ? "minus" : "plus",
      () => {
        stepSize(d);
      },
      $("sizes"),
    );
    if (d < 0) $("sizes").prepend(b);
  }
  function resetText(style) {
    $("content").disabled = !text;
    $("content").placeholder = text ? "Texto" : "Sin texto directo";
    $("content").value = text?.data.trim() || "";
    const first = style.fontFamily.match(/^(?:"[^"]*"|'[^']*'|[^,]+)/)?.[0] || "";
    $("family").value = first.trim().replace(/^["']|["']$/g, "");
    $("weight").value = style.fontWeight;
    normalWeight = +style.fontWeight < 700 ? style.fontWeight : "400";
    size.value = String(+parseFloat(style.fontSize).toFixed(2));
    choose(
      "align",
      { start: "left", end: "right" }[style.textAlign] || style.textAlign,
    );
    const flags = [
      +style.fontWeight >= 700,
      style.fontStyle !== "normal",
      style.textDecorationLine.includes("underline"),
    ];
    Array.from($("format").children).forEach((b, i) =>
      b.setAttribute("aria-pressed", flags[i]),
    );
  }
  function fontWarning(message) {
    const warning = $("font-warning");
    warning.textContent = message;
    warning.hidden = !message;
    $("family").querySelector("button").setAttribute("aria-describedby", warning.id);
  }
  return { textEditor, resetText, fontWarning };
}
