export function validSize(value) {
  return Number.isFinite(value) && value >= 1 && value <= 999;
}

export function validLength(value, allowPercent) {
  return /^(?:[0-9]+[.]?[0-9]*|[.][0-9]+)(?:px|%)?$/.test(value) &&
    (allowPercent || !value.endsWith("%")) && Number.isFinite(parseFloat(value));
}

export function validHex(value) {
  return /^(?:[a-f0-9]{3}|[a-f0-9]{6})$/i.test(value);
}

export function error(field, message) {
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
