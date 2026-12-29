import { error, validHex } from "./validation.js";

/** @param {CanvasRenderingContext2D} ctx */
export function mountColors(shell, sample, ensureBorder, ctx) {
  const { $, segments, choose, sheet } = shell;
  let key, paints, h, s, v;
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
      validHex(cleanHex())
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

  $("light").oninput = () => {
    v = $("light").value / 100;
    paint();
  };
  function resetColors(style) {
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
  return { target, resetColors };
}
