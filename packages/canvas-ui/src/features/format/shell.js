import css from "./controls.css?inline";
import { M3_SPRING_FAST, M3_SPRING_SPATIAL } from "../../lib/motion";

export function createShell(host) {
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
  function closeMenus() {
    shadow.querySelectorAll(".options").forEach((el) => (el.hidden = true));
    shadow
      .querySelectorAll(".menu>button")
      .forEach((el) => el.setAttribute("aria-expanded", "false"));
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


  function animateToolbar() {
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

  return {
    $, bar, sheet, shadow, icon, button, component, show, segments, choose,
    get current() { return current; },
    closeMenus, bloom, animateToolbar,
  };
}
