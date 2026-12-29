export function mountSliders($) {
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
}
