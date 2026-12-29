import css from "./controls.css?inline";
import {
  createElement,
  Type,
  Palette,
  SquareDashed,
  Link2,
  Unlink,
  RotateCcw,
  Check,
  TextCursorInput,
  Bold,
  Italic,
  Underline,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Baseline,
  PaintBucket,
  Square,
  Sun,
  Blend,
  Layers,
  Radius,
  Ban,
  Ellipsis,
  ChevronDown,
  Minus,
  Plus,
  X,
} from "lucide";
import { M3_SPRING_FAST, M3_SPRING_SPATIAL } from "../../lib/motion";
const icons = {
  Type,
  Palette,
  SquareDashed,
  Link2,
  Unlink,
  RotateCcw,
  Check,
  TextCursorInput,
  Bold,
  Italic,
  Underline,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Baseline,
  PaintBucket,
  Square,
  Sun,
  Blend,
  Layers,
  Radius,
  Ban,
  Ellipsis,
  ChevronDown,
  Minus,
  Plus,
  X,
};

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
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML =
    "<style>" +
    css +
    '</style><section><div id="panels"><div id="sheet" hidden><div id="material" class="os-squircle"></div></div></div><div id="bar" role="group" aria-label="Formato"></div></section>';
  const $ = (id) => shadow.getElementById(id),
    bar = $("bar");
  const sheet = $("sheet"),
    surface = $("material"),
    icon = (n) => '<i data-lucide="' + n + '"></i>';
  function button(title, n, action, parent = bar) {
    const b = document.createElement("button");
    b.title = title;
    b.setAttribute("aria-label", title);
    b.innerHTML = icon(n);
    b.onclick = action;
    parent.append(b);
    return b;
  }
  let current,
    revision = 0;
  function component(id, title, n, html) {
    const panel = document.createElement("article");
    panel.hidden = true;
    panel.innerHTML = html;
    panel.setAttribute("aria-label", title);
    sheet.append(panel);
    const trigger = button(title, n, () =>
      show(current === part ? null : part),
    );
    const part = { panel, trigger };
    trigger.dataset.view = id;
    trigger.setAttribute("aria-expanded", "false");
    return part;
  }
  function spring(fast) {
    const {
        stiffness: k,
        damping: d,
        mass: m,
      } = fast ? M3_SPRING_FAST : M3_SPRING_SPATIAL,
      a = d / (2 * m),
      w = Math.sqrt(k / m - a * a);
    return Array.from({ length: 31 }, (_, i) => {
      const t = i * (fast ? 0.01 : 0.015);
      return i === 30
        ? 1
        : 1 - Math.exp(-a * t) * (Math.cos(w * t) + (a / w) * Math.sin(w * t));
    });
  }
  function show(next) {
    if (next === current) return;
    const rev = ++revision,
      prev = current,
      from = (prev ? surface : next.trigger).getBoundingClientRect();
    surface.getAnimations().forEach((a) => a.cancel());
    if (prev) {
      prev.trigger.setAttribute("aria-expanded", "false");
      prev.panel.hidden = true;
    }
    current = next;
    sheet.hidden = false;
    const part = next || prev;
    part.panel.hidden = false;
    closeMenus();
    if (next)
      Array.from(next.panel.children).forEach((row, i) =>
        bloom(row, i * 32, 15),
      );
    if (next) next.trigger.setAttribute("aria-expanded", "true");
    const box = surface.getBoundingClientRect(),
      to = next ? box : part.trigger.getBoundingClientRect();
    const fast = !!prev,
      ms = matchMedia("(prefers-reduced-motion: reduce)").matches
        ? 0
        : fast
          ? 300
          : 450;
    const frames = spring(fast).map((p) => {
      const at = (k) => from[k] + (to[k] - from[k]) * p;
      const sx = at("width") / box.width,
        sy = at("height") / box.height;
      return {
        transform:
          "translate(" +
          (at("left") - box.left) +
          "px," +
          (at("top") - box.top) +
          "px) scale(" +
          sx +
          "," +
          sy +
          ")",
        borderRadius: 22 / sx + "px / " + 22 / sy + "px",
      };
    });
    const anim = surface.animate(frames, { duration: ms, fill: "both" });
    part.panel.getAnimations().forEach((a) => a.cancel());
    part.panel.animate(
      next
        ? [
            { opacity: 0, transform: "translateY(6px)" },
            { opacity: 1, transform: "none" },
          ]
        : [{ opacity: 1 }, { opacity: 0 }],
      {
        duration: ms * (next ? 0.4 : 0.18),
        delay: next ? ms * 0.17 : 0,
        fill: "both",
      },
    );
    anim.onfinish = () => {
      if (rev === revision) {
        sheet.hidden = !next;
        part.panel.hidden = !next;
        anim.cancel();
      }
    };
  }
  function segments(id, items, fn) {
    const group = $(id);
    items.forEach(([name, n, value]) => {
      const b = button(
        name,
        n,
        () => {
          choose(id, value);
          fn(value);
        },
        group,
      );
      b.dataset.value = value;
    });
  }
  function choose(id, v) {
    for (const b of $(id).children)
      b.setAttribute("aria-pressed", b.dataset.value === v);
  }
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
    const ok = Number.isFinite(n) && n >= 1 && n <= 999;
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
  for (const [name, n, key, value] of [
    ["Negrita", "bold", "fontWeight", "700"],
    ["Cursiva", "italic", "fontStyle", "italic"],
    ["Subrayado", "underline", "textDecoration", "underline"],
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

  const corners = ["TopLeft", "TopRight", "BottomRight", "BottomLeft"];
  const sides = ["Top", "Right", "Bottom", "Left"];
  const shapeNames = {
    "superellipse(0)": "bevel",
    "superellipse(1)": "round",
    "superellipse(2)": "squircle",
    "superellipse(-1)": "scoop",
    "superellipse(-infinity)": "notch",
  };
  let radii, shapes, linked, corner, strokes, widths;
  const uniform = (values) => values.every((v) => v === values[0]);
  const visibleStroke = () =>
    strokes.some((s, i) => !["none", "hidden"].includes(s) && widths[i] > 0);
  function displayStroke() {
    const on = visibleStroke(),
      mixed = !uniform(widths) || !uniform(strokes);
    choose("strokes", !on ? "none" : uniform(strokes) ? strokes[0] : "");
    $("width").limit(
      Math.max(16, Number($("width").getAttribute("aria-valuemax")), ...widths),
    );
    $("width").value = on ? widths[0] : 0;
    $("px").value = !on ? "0px" : mixed ? "Mixto" : widths[0] + "px";
    $("width").setAttribute("aria-valuetext", $("px").value);
    $("width").parentElement.classList.toggle("off", !on);
  }
  function writeWidth(value) {
    if (value > 0 && !visibleStroke()) {
      if (strokes.every((v) => v === "none" || v === "hidden")) {
        strokes.fill("solid");
        sample.style.borderStyle = "solid";
      }
    }
    widths.fill(value);
    sample.style.borderWidth = value + "px";
    displayStroke();
  }
  function ensureBorder() {
    if (!visibleStroke()) writeWidth(widths.find((n) => n > 0) || 2);
  }
  segments(
    "strokes",
    [
      ["Sin borde", "ban", "none"],
      ["Continuo", "square", "solid"],
      ["Discontinuo", "square-dashed", "dashed"],
      ["Punteado", "ellipsis", "dotted"],
    ],
    (value) => {
      sample.style.borderStyle = value;
      strokes.fill(value);
      if (value !== "none") ensureBorder();
      displayStroke();
    },
  );
  $("width").oninput = () => writeWidth($("width").value);
  function displayCorners() {
    $("link").setAttribute("aria-pressed", linked);
    $("link").setAttribute(
      "aria-label",
      linked ? "Desvincular esquinas" : "Vincular esquinas",
    );
    $("link").title = $("link").getAttribute("aria-label");
    $("link")
      .querySelectorAll("svg,i")
      .forEach(
        (el, i) =>
          (el.style.display = (linked ? i === 0 : i === 1) ? "" : "none"),
      );
    const mixed = !uniform(radii) || !uniform(shapes);
    $("corners").classList.toggle("linked", linked);
    $("corners").setAttribute(
      "aria-label",
      mixed ? "Esquinas con valores distintos" : "Esquinas",
    );
    Array.from($("corners").children).forEach((b, i) => {
      b.setAttribute("aria-pressed", linked || i === corner);
      b.lastChild.textContent = radii[i];
      b.title = b.getAttribute("aria-label") + " · " + radii[i];
    });
    const value = radii[corner];
    $("round").value = value;
    const n = parseFloat(value) || 0;
    $("radius").limit(
      Math.max(
        value.endsWith("%") ? 100 : 64,
        Number($("radius").getAttribute("aria-valuemax")),
        n,
      ),
    );
    $("radius").value = n;
    $("radius").setAttribute("aria-valuetext", value);
    choose("shape", shapes[corner]);
  }
  function applyCorner(prop, value) {
    for (const [i, name] of corners.entries()) {
      if (!linked && i !== corner) continue;
      if (prop === "radius") {
        radii[i] = value;
        sample.style["border" + name + "Radius"] = value;
      } else {
        shapes[i] = value;
        sample.style["corner" + name + "Shape"] = value;
      }
    }
    displayCorners();
  }
  function initBorders(style) {
    widths = sides.map(
      (side) => parseFloat(style["border" + side + "Width"]) || 0,
    );
    strokes = sides.map((side) => style["border" + side + "Style"] || "none");
    radii = corners.map((c) => style["border" + c + "Radius"] || "0px");
    shapes = corners.map((c) => {
      const shape = style["corner" + c + "Shape"];
      return shapeNames[shape] || shape || "round";
    });
    linked = uniform(radii) && uniform(shapes);
    corner = 0;
    displayStroke();
    displayCorners();
  }
  [
    "Superior izquierda",
    "Superior derecha",
    "Inferior derecha",
    "Inferior izquierda",
  ].forEach((name, i) => {
    const b = document.createElement("button");
    b.setAttribute("aria-label", name);
    b.innerHTML = "<i></i><span></span>";
    b.onclick = () => {
      corner = i;
      linked = false;
      displayCorners();
    };
    $("corners").append(b);
  });
  $("link").onclick = () => {
    linked = !linked;
    displayCorners();
  };
  $("radius").oninput = () =>
    applyCorner(
      "radius",
      $("radius").value + (radii[corner].endsWith("%") ? "%" : "px"),
    );
  for (const id of ["round", "px"]) {
    const field = $(id);
    field.oninput = () => {
      const value = field.value.trim().replace(",", ".");
      const valid =
        /^(?:[0-9]+[.]?[0-9]*|[.][0-9]+)(?:px|%)?$/.test(value) &&
        !(id === "px" && value.endsWith("%")) &&
        Number.isFinite(parseFloat(value));
      error(
        field,
        valid
          ? ""
          : id === "px"
            ? "Usa un grosor positivo o cero en px"
            : "Usa un radio en px o %, por ejemplo 12px",
      );
    };
    field.onchange = () => {
      if (field.hasAttribute("aria-invalid")) return;
      const n = parseFloat(field.value.replace(",", "."));
      if (id === "px") writeWidth(n);
      else
        applyCorner(
          "radius",
          n + (field.value.trim().endsWith("%") ? "%" : "px"),
        );
    };
    field.onkeydown = (e) => {
      if (e.key === "Enter") field.blur();
    };
  }
  $("chip").onclick = () => {
    target("borderColor");
    show(colors);
  };

  function slider(id, label, max) {
    const el = $(id);
    el.className = "track";
    el.tabIndex = 0;
    el.setAttribute("role", "slider");
    el.setAttribute("aria-label", label);
    el.setAttribute("aria-valuemax", max);
    el.setAttribute("aria-valuemin", 0);
    el.innerHTML = "<i></i><b></b>";
    el.limit = (value) => {
      max = value;
      el.setAttribute("aria-valuemax", max);
    };
    let n = 0;
    Object.defineProperty(el, "value", {
      get: () => n,
      set: (x) => {
        n = Math.max(0, Math.min(max, x));
        el.style.setProperty("--pos", 3 + (94 * n) / max + "%");
        el.setAttribute("aria-valuenow", n);
      },
    });
    function move(e) {
      const r = el.getBoundingClientRect();
      el.value = Math.round(
        (((e.clientX - r.left) / r.width - 0.03) * max) / 0.94,
      );
      el.oninput();
    }
    el.onpointerdown = (e) => {
      el.setPointerCapture(e.pointerId);
      move(e);
    };
    el.onpointermove = (e) => {
      if (el.hasPointerCapture(e.pointerId)) move(e);
    };
    el.onkeydown = (e) => {
      const x = {
        ArrowLeft: n - 1,
        ArrowDown: n - 1,
        ArrowRight: n + 1,
        ArrowUp: n + 1,
        Home: 0,
        End: max,
      }[e.key];
      if (x !== undefined) {
        e.preventDefault();
        el.value = x;
        el.oninput();
      }
    };
  }
  slider("width", "Grosor", 16);
  slider("radius", "Radio", 64);
  slider("alpha", "Opacidad", 100);
  slider("light", "Brillo", 100);
  $("light").oninput = () => {
    v = $("light").value / 100;
    paint();
  };
  const probe = document.createElement("canvas").getContext("2d");
  function available(name) {
    function width(base) {
      probe.font = '48px "' + name + '", ' + base;
      return probe.measureText("Riquex MWim 12345").width;
    }
    return width("monospace") === width("serif");
  }
  const fonts = [
    "Google Sans Flex",
    "Google Sans Code",
    ...[
      "Arial",
      "Arial Black",
      "Arial Narrow",
      "Aptos",
      "Bahnschrift",
      "Calibri",
      "Cambria",
      "Candara",
      "Century Gothic",
      "Comic Sans MS",
      "Consolas",
      "Constantia",
      "Corbel",
      "Courier New",
      "Ebrima",
      "Franklin Gothic Medium",
      "Gabriola",
      "Gadugi",
      "Garamond",
      "Georgia",
      "Impact",
      "Ink Free",
      "Inter",
      "Lucida Console",
      "Lucida Sans Unicode",
      "Malgun Gothic",
      "Microsoft Sans Serif",
      "Palatino Linotype",
      "Roboto",
      "Segoe Print",
      "Segoe Script",
      "Segoe UI",
      "Segoe UI Variable",
      "Sitka Text",
      "Sylfaen",
      "Tahoma",
      "Times New Roman",
      "Trebuchet MS",
      "Verdana",
      "Yu Gothic",
    ].filter(available),
  ];
  // Faces belonging to the iframe may not be available in the panel.
  const localFonts = new Set(fonts);
  for (const name of frameFamilies) {
    if (!fonts.some(f => f.toLowerCase() === name.toLowerCase())) fonts.push(name);
  }
  function fontOption(b, key) {
    if (localFonts.has(key)) b.style.fontFamily = JSON.stringify(key);
    b.insertAdjacentHTML("beforeend", icon("check"));
  }
  function weightOption(b, key, label) {
    const sample = document.createElement("span");
    sample.textContent = "Aa";
    sample.style.fontWeight = key;
    sample.setAttribute("aria-hidden", "true");
    b.setAttribute("aria-label", label);
    b.title = label;
    b.replaceChildren(sample, label.split(" · ")[0]);
  }
  function menu(id, title, values) {
    const root = $(id),
      family = id === "family";
    const list = document.createElement("div");
    list.className = "options " + id + "-options";
    list.hidden = true;
    list.id = id + "-choices";
    list.setAttribute("role", "group");
    list.setAttribute("aria-label", "Opciones de " + title.toLowerCase());
    const trigger = button(
      title,
      "chevron-down",
      () => {
        const open = list.hidden;
        closeMenus();
        if (!open) return;
        list.hidden = false;
        trigger.setAttribute("aria-expanded", "true");
        if (family) {
          search.value = "";
          filter();
          search.focus({ preventScroll: true });
        }
        const active = items.querySelector("[aria-pressed=true]");
        items.scrollTop = active ? active.offsetTop - (items.clientHeight-active.offsetHeight)/2 : 0;
        if (!family) (active || items.firstElementChild)?.focus({ preventScroll: true });
        bloom(list, 0, 9);
      },
      root,
    );
    trigger.setAttribute("aria-controls", list.id);
    trigger.setAttribute("aria-expanded", "false");
    const caption = document.createElement("span");
    trigger.prepend(caption);
    const items = document.createElement("div");
    items.className = "choices";
    const search = document.createElement("input");
    function filter() {
      list.querySelector(".line button").hidden = !search.value;
      items.scrollTop = 0;
      const q = search.value.trim().toLowerCase();
      for (const b of items.children)
        b.hidden = !b.textContent.toLowerCase().includes(q);
      items.classList.toggle(
        "empty",
        !items.querySelector("button:not([hidden])"),
      );
    }
    if (family) {
      const row = document.createElement("div");
      row.className = "line";
      search.placeholder = "Buscar fuente";
      search.setAttribute("aria-label", search.placeholder);
      row.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>';
      row.append(search);
      const clear = button(
        "Limpiar búsqueda",
        "x",
        () => {
          search.value = "";
          filter();
          search.focus();
        },
        row,
      );
      clear.hidden = true;
      search.oninput = filter;
      list.append(row);
    }
    list.append(items);
    $("panels").append(list);
    list.onkeydown = (e) => {
      const visible = Array.from(
        items.querySelectorAll("button:not([hidden])"),
      );
      if (e.key === "Enter" && e.target === search) visible[0]?.click();
      const step = { ArrowDown: 3, ArrowUp: -3, ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!family && step) {
        e.preventDefault();
        const index = visible.indexOf(e.target);
        visible[index < 0 ? 0 : index + step]?.focus();
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        visible[
          Math.max(
            0,
            Math.min(
              visible.length - 1,
              visible.indexOf(e.target) + (e.key === "ArrowDown" ? 1 : -1),
            ),
          )
        ]?.focus();
      }
    };
    let value;
    Object.defineProperty(root, "value", {
      get: () => value,
      set: (x) => {
        value = String(x).trim();
        caption.textContent = Object.hasOwn(values, value) ? values[value] : value;
        trigger.title = caption.textContent;
        if (family) caption.style.fontFamily = localFonts.has(value) ? JSON.stringify(value) : "";
        for (const b of items.children)
          b.setAttribute("aria-pressed", b.dataset.value === value);
      },
    });
    for (const [key, label] of Object.entries(values)) {
      const b = document.createElement("button");
      b.textContent = label;
      b.dataset.value = key;
      if (family) fontOption(b, key);
      else weightOption(b, key, label);
      b.onclick = () => {
        root.value = key;
        root.onchange({ target: root });
        closeMenus();
        trigger.focus({ preventScroll: true });
      };
      items.append(b);
    }
  }
  function closeMenus() {
    shadow.querySelectorAll(".options").forEach((el) => (el.hidden = true));
    shadow
      .querySelectorAll(".menu>button")
      .forEach((el) => el.setAttribute("aria-expanded", "false"));
  }
  shadow.addEventListener("pointerdown", (e) => {
    if (!e.target.closest(".menu,.options")) closeMenus();
  });
  menu("family", "Fuente", Object.fromEntries(fonts.map((n) => [n, n])));
  menu("weight", "Peso", {
    100: "Thin · 100",
    200: "ExtraLight · 200",
    300: "Light · 300",
    400: "Regular · 400",
    500: "Medium · 500",
    600: "Semibold · 600",
    700: "Bold · 700",
    800: "ExtraBold · 800",
    900: "Black · 900",
  });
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
  for (const [shape, name] of Object.entries({
    round: "Redonda",
    squircle: "Squircle",
    bevel: "Bisel",
    scoop: "Cóncava",
    notch: "Muesca",
  })) {
    const b = document.createElement("button");
    b.title = name;
    b.setAttribute("aria-label", name);
    b.dataset.value = shape;
    b.innerHTML = '<span style="corner-shape:' + shape + '"></span>';
    b.onclick = () => {
      applyCorner("shape", shape);
      if (
        !parseFloat(radii[corner]) &&
        (!linked || radii.every((r) => !parseFloat(r)))
      )
        applyCorner("radius", "16px");
    };
    $("shape").append(b);
  }
  let key, paints, h, s, v;
  const ctx = document.createElement("canvas").getContext("2d");
  function token(name) {
    const probe = document.createElement("span");
    probe.style.color = "var(--cs-" + name + ")";
    document.body.append(probe);
    ctx.fillStyle = getComputedStyle(probe).color;
    ctx.fillRect(0, 0, 1, 1);
    probe.remove();
    return Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3), (n) =>
      n.toString(16).padStart(2, "0"),
    )
      .join("")
      .toUpperCase();
  }
  segments(
    "targets",
    [
      ["Color del texto", "baseline", "color"],
      ["Relleno", "paint-bucket", "backgroundColor"],
      ["Color del contorno", "square", "borderColor"],
    ],
    target,
  );
  function target(k) {
    key = k;
    choose("targets", k);
    $("alpha").value = paints[k].alpha;
    readHex(paints[k].hex, false);
  }
  function readHex(hex, edit = true) {
    const [r, g, b] = hex.match(/../g).map((n) => parseInt(n, 16) / 255);
    v = Math.max(r, g, b);
    const d = v - Math.min(r, g, b);
    s = v ? d / v : 0;
    h = d
      ? (360 +
          60 *
            (v === r
              ? (g - b) / d
              : v === g
                ? 2 + (b - r) / d
                : 4 + (r - g) / d)) %
        360
      : 290;
    paint(edit);
  }
  function paint(edit = true, adjustingAlpha = false) {
    const hex = [5, 3, 1]
      .map((n) => {
        const k = (n + h / 60) % 6;
        return Math.round(
          255 * v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1))),
        )
          .toString(16)
          .padStart(2, "0");
      })
      .join("")
      .toUpperCase();
    if (
      !adjustingAlpha &&
      edit &&
      paints[key].alpha === 0 &&
      !+$("alpha").value
    )
      $("alpha").value = 100;
    const alpha = +$("alpha").value;
    paints[key] = { hex, alpha };
    $("hex").value = hex;
    $("pct").textContent = alpha + "%";

    const angle = (h * Math.PI) / 180;
    $("point").style.left = 50 + 50 * s * Math.cos(angle) + "%";
    $("point").style.top = 50 + 50 * s * Math.sin(angle) + "%";
    $("light").value = Math.round(v * 100);
    $("lum").textContent = $("light").value + "%";
    error($("hex"), "");
    sheet.style.setProperty("--current", "#" + hex);
    sheet.style.setProperty(
      "--rgba",
      "#" +
        hex +
        Math.round(alpha * 2.55)
          .toString(16)
          .padStart(2, "0"),
    );
    $("plane").setAttribute("aria-valuenow", Math.round(h));
    $("plane").setAttribute(
      "aria-valuetext",
      "Tono " + Math.round(h) + "°, saturación " + Math.round(s * 100) + " %",
    );
    for (const b of $("swatches").children)
      b.classList.toggle("chosen", b.dataset.hex === hex);
    if (edit) {
      sample.style[key] =
        "#" +
        hex +
        Math.round((alpha * 255) / 100)
          .toString(16)
          .padStart(2, "0");
      if (key === "borderColor") {
        ensureBorder();
        $("chip").style.background = sample.style.borderColor;
      }
    }
  }
  for (const [n, name] of Object.entries({
    "on-primary": "Oscuro",
    ink: "Claro",
    "secondary-container": "Ciruela",
    primary: "Lavanda",
    sky: "Cielo",
    mint: "Menta",
    amber: "Ámbar",
    coral: "Coral",
  })) {
    const b = document.createElement("button");
    b.title = name;
    b.setAttribute("aria-label", name);
    b.dataset.hex = token(n);
    b.style.setProperty("--swatch", "var(--cs-" + n + ")");
    b.onclick = () => readHex(b.dataset.hex);
    $("swatches").append(b);
  }
  const hexField = $("hex");
  const cleanHex = () => hexField.value.trim().replace(/^#/, "");
  hexField.oninput = () =>
    error(
      hexField,
      /^(?:[a-f0-9]{3}|[a-f0-9]{6})$/i.test(cleanHex())
        ? ""
        : "Usa 3 o 6 dígitos HEX, por ejemplo #FF00FF",
    );
  hexField.onchange = () => {
    if (hexField.hasAttribute("aria-invalid")) return;
    const code = cleanHex();
    readHex(code.length === 3 ? [...code].map((c) => c + c).join("") : code);
  };
  hexField.onkeydown = (e) => {
    if (e.key === "Enter") hexField.blur();
  };
  $("alpha").oninput = () => paint(true, true);
  $("plane").onkeydown = (e) => {
    if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key))
      return;
    e.preventDefault();
    const step = e.shiftKey ? 10 : 1;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight")
      h = (h + (e.key === "ArrowLeft" ? -step : step) + 360) % 360;
    else s = clamp(s + (e.key === "ArrowUp" ? step : -step) / 100);
    if (!v) v = 1;
    paint();
  };
  const clamp = (x) => Math.min(1, Math.max(0, x));
  $("plane").onpointerdown = (e) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pick(e);
  };
  $("plane").onpointermove = (e) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) pick(e);
  };
  function pick(e) {
    const r = $("plane").getBoundingClientRect();
    const x = e.clientX - r.left - r.width / 2,
      y = e.clientY - r.top - r.height / 2;
    s = clamp((Math.hypot(x, y) * 2) / r.width);
    h = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
    if (!v) v = 1;
    paint();
  }

  function reset() {
    restore();
    shadow
      .querySelectorAll("[aria-invalid=true]")
      .forEach((field) => error(field, ""));
    const style = initialStyle;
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
    initBorders(style);
    paints = {};
    for (const key of ["color", "backgroundColor", "borderColor"]) {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = key === "borderColor" ? style.borderTopColor : style[key];
      ctx.fillRect(0, 0, 1, 1);
      const rgba = ctx.getImageData(0, 0, 1, 1).data;
      paints[key] = {
        hex: Array.from(rgba.slice(0, 3), (n) =>
          n.toString(16).padStart(2, "0"),
        ).join(""),
        alpha: Math.round(rgba[3] / 2.55),
      };
    }
    $("chip").style.background = style.borderTopColor;
    target("backgroundColor");
  }
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  function bloom(el, delay = 0, distance = 10) {
    if (reduced()) return;
    el.getAnimations().forEach((a) => a.cancel());
    el.animate(
      spring(true).map((p) => ({
        opacity: Math.min(1, p * 1.6),
        transform:
          "translateY(" +
          distance * (1 - p) +
          "px) scale(" +
          (0.73 + 0.27 * p) +
          "," +
          (0.45 + 0.55 * p) +
          ")",
      })),
      { duration: 330, delay, fill: "backwards" },
    );
  }

  const decision = document.createElement("dialog");
  decision.setAttribute("aria-label", "Cambios sin guardar");
  decision.innerHTML =
    '<strong>¿Guardar los cambios?</strong><div class="line"><button id="stay">Seguir editando</button><button id="drop">Descartar</button><button id="keep">Guardar</button></div>';
  shadow.append(decision);
  $("stay").onclick = () => decision.close();
  $("keep").onclick = () => {
    decision.close();
    save();
  };
  const hint = document.createElement("div");
  hint.id = "hint";
  hint.hidden = true;
  hint.setAttribute("role", "tooltip");
  shadow.append(hint);
  const shortcuts = {
    Listo: "Ctrl + Intro",
    Cancelar: "Esc",
    Color: "",
    "Rueda de color": "← → tono · ↑ ↓ saturación",
  };
  let delay;
  function hideHint() {
    clearTimeout(delay);
    hint.hidden = true;
  }
  function help(e) {
    const b = e.target.closest("button,[role=slider],#plane");
    if (!b || b.closest(".options,dialog")) return;
    const label = b.getAttribute("aria-label") || b.title;
    if (!label) return;
    hideHint();
    delay = setTimeout(
      () => {
        if (!b.isConnected || !b.offsetWidth) return;
        hint.textContent =
          label + (shortcuts[label] ? " · " + shortcuts[label] : "");
        hint.hidden = false;
        const r = b.getBoundingClientRect();
        hint.style.left =
          Math.max(
            5,
            Math.min(
              innerWidth - hint.offsetWidth - 5,
              r.left + (r.width - hint.offsetWidth) / 2,
            ),
          ) + "px";
        hint.style.top =
          (r.top > 50 ? r.top - hint.offsetHeight - 6 : r.bottom + 6) + "px";
      },
      e.type === "focusin" ? 150 : 420,
    );
  }
  shadow.addEventListener("pointerover", help);
  shadow.addEventListener("focusin", help);
  for (const event of ["pointerout", "focusout", "pointerdown", "click"])
    shadow.addEventListener(event, hideHint);
  const invalid = () => shadow.querySelector("[aria-invalid=true]");
  function error(field, message) {
    const panel = field.closest("article");
    let status = panel.querySelector(".feedback");
    if (!status) {
      status = document.createElement("div");
      status.className = "feedback";
      status.setAttribute("role", "alert");
      status.id = "feedback-" + panel.getAttribute("aria-label");
      panel.append(status);
    }
    if (message) {
      field.setAttribute("aria-invalid", "true");
      field.setAttribute("aria-describedby", status.id);
      field.dataset.problem = message;
    } else {
      field.removeAttribute("aria-invalid");
      field.removeAttribute("aria-describedby");
    }
    status.textContent =
      panel.querySelector("[aria-invalid=true]")?.dataset.problem || "";
    status.hidden = !status.textContent;
  }
  function validate() {
    if (shadow.activeElement instanceof HTMLInputElement)
      shadow.activeElement.blur();
    const field = invalid();
    if (!field) return true;
    const part = [textEditor, colors, borders].find((p) =>
      p.panel.contains(field),
    );
    if (part !== current) show(part);
    closeMenus();
    field.focus();
    field.select();
    return false;
  }
  function escape() {
    hideHint();
    if (decision.open) {
      decision.close();
      return true;
    }
    const menu = shadow.querySelector(".menu>button[aria-expanded=true]");
    if (menu) {
      closeMenus();
      menu.focus();
      return true;
    }
    if (current) {
      const trigger = current.trigger;
      show(null);
      trigger.focus();
      return true;
    }
    return false;
  }
  function confirm(discard) {
    if (decision.open) return;
    hideHint();
    $("drop").onclick = () => {
      decision.close();
      discard();
    };
    decision.showModal();
    $("stay").focus();
  }
  shadow.addEventListener("keydown", (e) => {
    if (!decision.open && (e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      save();
    }
  });
  button("Cancelar", "x", cancel);
  for (const node of shadow.querySelectorAll("[data-lucide]")) {
    const name = node.dataset.lucide.replace(/(^|-)(.)/g, (_, dash, c) =>
      c.toUpperCase(),
    );
    node.replaceWith(
      createElement([
        "svg",
        {
          viewBox: "0 0 24 24",
          fill: "none",
          stroke: "currentColor",
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
          "aria-hidden": true,
        },
        icons[name],
      ]),
    );
  }
  reset();
  if (!reduced()) {
    bar.animate(
      spring(false).map((p) => ({
        opacity: Math.min(1, p * 2),
        borderRadius: 32 - 10 * p + "px",
        transform:
          "translateY(" +
          46 * (1 - p) +
          "px) scale(" +
          (0.16 + 0.84 * p) +
          "," +
          (0.22 + 0.78 * p) +
          ")",
      })),
      { duration: 510 },
    );
    Array.from(bar.children).forEach((b, i) =>
      bloom(b, 55 + Math.abs(i - 2) * 34, 12),
    );
  }
  shadow.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b && b.isConnected && b.offsetWidth && !reduced()) {
      b.animate(
        spring(true).map((p) => ({
          transform: "scale(" + (0.83 + 0.17 * p) + ")",
          borderRadius: 7 + 9 * p + "px",
        })),
        { duration: 310 },
      );
    }
  });
  function fontWarning(message) {
    const warning = $("font-warning");
    warning.textContent = message;
    warning.hidden = !message;
    $("family").querySelector("button").setAttribute("aria-describedby", warning.id);
  }
  return { escape, validate, confirm, fontWarning, invalid: () => !!invalid() };
}
