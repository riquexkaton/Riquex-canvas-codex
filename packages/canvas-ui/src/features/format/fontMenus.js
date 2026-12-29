/** @param {CanvasRenderingContext2D} probe */
export function mountFontMenus(shell, probe, frameFamilies) {
  const { $, icon, button, bloom, shadow, closeMenus } = shell;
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
        const active = buttons().find(b => b.getAttribute("aria-pressed") === "true");
        items.scrollTop = active ? active.offsetTop - (items.clientHeight-active.offsetHeight)/2 : 0;
        if (!family) (active || items.querySelector("button"))?.focus({ preventScroll: true });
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
    const buttons = () => Array.from(items.querySelectorAll("button"));
    let clear;
    function filter() {
      clear.hidden = !search.value;
      items.scrollTop = 0;
      const q = search.value.trim().toLowerCase();
      for (const b of buttons())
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
      clear = button(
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
      const visible = buttons().filter(b => !b.hidden);
      const focused = visible.findIndex(b => b === e.target);
      if (e.key === "Enter" && e.target === search) visible[0]?.click();
      const step = { ArrowDown: 3, ArrowUp: -3, ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!family && step) {
        e.preventDefault();
        const index = focused;
        visible[index < 0 ? 0 : index + step]?.focus();
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        visible[
          Math.max(
            0,
            Math.min(
              visible.length - 1,
              focused + (e.key === "ArrowDown" ? 1 : -1),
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
        for (const b of buttons())
          b.setAttribute("aria-pressed", String(b.dataset.value === value));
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
}
