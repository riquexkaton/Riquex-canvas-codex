import css from "./controls.css?inline";
import {
  createElement,
  Type,
  Palette,
  SquareDashed,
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
) {
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML =
    "<style>" +
    css +
    '</style><section><div id="sheet" hidden><div id="material" class="os-squircle"></div></div><div id="bar" role="group" aria-label="Formato"></div></section>';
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
<div class="line" id="sizes"><input id="size" inputmode="numeric" maxlength="2" aria-label="Tamaño"></div></div>
<div class="line"><div class="segment grow" id="format"></div><div class="segment grow" id="align"></div></div>
<div class="menu" id="weight"></div>`,
  );
  $("content").oninput = (e) => (text.data = e.target.value);

  $("family").onchange = (e) => (sample.style.fontFamily = e.target.value);
  $("size").oninput = (e) => {
    if (+e.target.value >= 8 && +e.target.value <= 48)
      sample.style.fontSize = e.target.value + "px";
  };
  $("size").onchange = () =>
    ($("size").value = parseInt(sample.style.fontSize));
  $("weight").onchange = () => {
    sample.style.fontWeight = $("weight").value;
    $("format").firstChild.setAttribute(
      "aria-pressed",
      $("weight").value === "700",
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
          $("weight").value = on ? "700" : "400";
          $("weight").onchange();
        } else
          sample.style[key] = on
            ? value
            : key === "fontStyle"
              ? "normal"
              : "none";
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
    (v) => (sample.style.textAlign = v),
  );
  const colors = component(
    "paint",
    "Color",
    "palette",
    `
<div class="segment" id="targets"></div>
<div class="line" style="gap:15px"><div id="plane"><span id="point"></span></div>
<div class="stack"><div id="preview"></div><div id="swatches"></div><div class="line field">#<input id="hex" aria-label="HEX" maxlength="6"></div></div></div>
<div class="line field">${icon("sun")}<div id="light"></div><output id="lum"></output></div>
<div class="line field">${icon("blend")}<div id="alpha"></div><output id="pct"></output></div>`,
  );
  const borders = component(
    "border",
    "Bordes",
    "square-dashed",
    `
<div class="line"><div class="segment grow" id="strokes"></div><button id="chip" title="Color del borde" aria-label="Color del borde"></button></div>
<div class="line field" title="Grosor">${icon("layers")}<div id="width"></div><output id="px"></output></div>
<div id="shape" class="segment"></div><div class="line field" title="Radio">${icon("radius")}<div id="radius"></div><output id="round"></output></div>`,
  );
  bar.insertAdjacentHTML("beforeend", "<b></b>");
  button("Restablecer", "rotate-ccw", reset);
  button("Listo", "check", save).id = "apply";
  segments(
    "strokes",
    [
      ["Sin borde", "ban", "none"],
      ["Continuo", "square", "solid"],
      ["Discontinuo", "square-dashed", "dashed"],
      ["Punteado", "ellipsis", "dotted"],
    ],
    (v) => {
      sample.style.borderStyle = v;
      if (v !== "none") ensureBorder();
    },
  );
  function ensureBorder() {
    if (!+$("width").value) $("width").value = 2;
    if (!sample.style.borderStyle || sample.style.borderStyle === "none")
      sample.style.borderStyle = "solid";
    $("width").oninput();
  }
  $("width").oninput = () => {
    const v = $("width").value;
    if (
      +v &&
      (!sample.style.borderStyle || sample.style.borderStyle === "none")
    )
      sample.style.borderStyle = "solid";
    sample.style.borderWidth = v + "px";
    $("px").textContent = v + "px";
    choose("strokes", +v ? sample.style.borderStyle : "none");
  };
  $("radius").oninput = () =>
    (sample.style.borderRadius = $("round").textContent =
      $("radius").value + "px");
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
    let n = 0;
    Object.defineProperty(el, "value", {
      get: () => n,
      set: (x) => {
        n = Math.max(0, Math.min(max, Math.round(x)));
        el.style.setProperty("--pos", 3 + (94 * n) / max + "%");
        el.setAttribute("aria-valuenow", n);
      },
    });
    function move(e) {
      const r = el.getBoundingClientRect();
      el.value = (((e.clientX - r.left) / r.width - 0.03) * max) / 0.94;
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
  function menu(id, title, values) {
    const root = $(id),
      trigger = button(
        title,
        "chevron-down",
        () => {
          const open = list.hidden;
          closeMenus();
          list.hidden = !open;
          if (open) {
            bloom(list, 0, 9);
            Array.from(list.children).forEach((b, i) => bloom(b, i * 24, 4));
          }
        },
        root,
      );
    const caption = document.createElement("span");
    trigger.prepend(caption);
    const list = document.createElement("div");
    list.className = "options";
    list.hidden = true;
    root.append(list);
    let value;
    Object.defineProperty(root, "value", {
      get: () => value,
      set: (x) => {
        value = String(x);
        caption.textContent = values[value] ?? value;
        chooseList();
      },
    });
    function chooseList() {
      for (const b of list.children)
        b.setAttribute("aria-pressed", b.dataset.value === value);
    }
    for (const [key, label] of Object.entries(values)) {
      const b = document.createElement("button");
      b.textContent = label;
      b.dataset.value = key;
      if (id === "weight") b.style.fontWeight = key;
      b.onclick = () => {
        root.value = key;
        root.onchange({ target: root });
        closeMenus();
        trigger.focus();
      };
      list.append(b);
    }
  }
  function closeMenus() {
    shadow.querySelectorAll(".options").forEach((el) => (el.hidden = true));
  }
  shadow.addEventListener("pointerdown", (e) => {
    if (!e.target.closest(".menu")) closeMenus();
  });
  menu(
    "family",
    "Fuente",
    Object.fromEntries(
      ["Google Sans Flex", "Georgia", "Arial", "Consolas"].map((n) => [n, n]),
    ),
  );
  menu("weight", "Peso", {
    400: "Regular · 400",
    500: "Medium · 500",
    600: "Semibold · 600",
    700: "Bold · 700",
  });
  for (const d of [-1, 1]) {
    const b = button(
      d < 0 ? "Reducir" : "Aumentar",
      d < 0 ? "minus" : "plus",
      () => {
        $("size").value = Math.min(48, Math.max(8, +$("size").value + d));
        $("size").oninput();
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
      choose("shape", shape);
      sample.style.cornerShape = shape;
      if (!+$("radius").value) {
        $("radius").value = 16;
        $("radius").oninput();
      }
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
  function paint(edit = true) {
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
    if (edit && paints[key].alpha === 0 && !+$("alpha").value)
      $("alpha").value = 100;
    const alpha = +$("alpha").value;
    paints[key] = { hex, alpha };
    $("hex").value = hex;
    $("pct").textContent = alpha + "%";

    const angle = (h * Math.PI) / 180;
    $("point").style.left = 50 + 50 * s * Math.cos(angle) + "%";
    $("point").style.top = 50 + 50 * s * Math.sin(angle) + "%";
    $("light").value = v * 100;
    $("lum").textContent = $("light").value + "%";
    sheet.style.setProperty("--current", "#" + hex);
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
  $("hex").onchange = (e) =>
    /^[a-f0-9]{6}$/i.test(e.target.value)
      ? readHex(e.target.value)
      : paint(false);

  $("alpha").oninput = () => paint();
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
    const style = initialStyle;
    $("content").disabled = !text;
    $("content").placeholder = text ? "Texto" : "Sin texto directo";
    $("content").value = text?.data.trim() || "";
    $("family").value = style.fontFamily.split(",")[0].replace(/["']/g, "");
    $("weight").value = style.fontWeight;
    $("size").value = parseFloat(style.fontSize);
    choose(
      "align",
      { start: "left", end: "right" }[style.textAlign] || style.textAlign,
    );
    const flags = [
      +style.fontWeight >= 700,
      style.fontStyle === "italic",
      style.textDecorationLine.includes("underline"),
    ];
    Array.from($("format").children).forEach((b, i) =>
      b.setAttribute("aria-pressed", flags[i]),
    );
    $("width").value = parseFloat(style.borderTopWidth);
    $("px").textContent = $("width").value + "px";
    $("radius").value = parseFloat(style.borderTopLeftRadius);
    $("round").textContent = $("radius").value + "px";
    choose("strokes", style.borderTopStyle);
    choose("shape", sample.style.cornerShape || "round");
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
}
