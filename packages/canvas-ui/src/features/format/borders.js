import { error, validLength } from "./validation.js";

export function mountBorders(shell, sample) {
  const { $, choose, segments } = shell;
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
      const valid = validLength(value, id !== "px");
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
  return { initBorders, ensureBorder };
}
