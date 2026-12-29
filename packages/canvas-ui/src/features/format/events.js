export function bindEditorEvents(shell, panels, save) {
  const { shadow, $, show, closeMenus } = shell;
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
  function validate() {
    if (shadow.activeElement instanceof HTMLInputElement)
      shadow.activeElement.blur();
    const field = invalid();
    if (!field) return true;
    const part = panels.find((p) =>
      p.panel.contains(field),
    );
    if (part !== shell.current) show(part);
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
    if (shell.current) {
      const trigger = shell.current.trigger;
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
  return {
    escape, validate, confirm,
    conflict() {
      if ($("conflict")) return;
      const status = document.createElement("div");
      status.id = "conflict";
      status.setAttribute("role", "alert");
      status.textContent = "El frame cambió. Copia lo que quieras conservar antes de descartar el borrador.";
      $("panels").prepend(status);
      $("apply").setAttribute("aria-describedby", status.id);
    },
    invalid: () => !!invalid(),
    dispose() {
      hideHint();
      if (decision.open) decision.close();
    }
  };
}
