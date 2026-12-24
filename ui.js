/* Componentes comunes: avisos (toast) y confirmaciones con diálogo propio, en lugar de alert/confirm del navegador */
(() => {
  "use strict";

  function toastHost() {
    let host = document.getElementById("toasts");
    if (!host) {
      host = document.createElement("div");
      host.id = "toasts";
      host.setAttribute("role", "status");
      host.setAttribute("aria-live", "polite");
      document.body.append(host);
    }
    return host;
  }

  // Aviso breve en la esquina. type: "info" | "success" | "error"
  window.toast = (message, type = "info") => {
    const t = document.createElement("div");
    t.className = `toast ${type}`;
    t.textContent = message;
    toastHost().append(t);
    setTimeout(() => t.classList.add("out"), 3400);
    setTimeout(() => t.remove(), 3800);
  };

  // Confirmación con botones propios. Devuelve una promesa con true o false.
  window.confirmAsk = (message, { okText = "Confirmar", cancelText = "Cancelar", danger = false } = {}) =>
    new Promise((resolve) => {
      const dlg = document.createElement("dialog");
      dlg.className = "confirm";
      dlg.setAttribute("aria-label", "Confirmación");

      const text = document.createElement("p");
      text.textContent = message;

      const cancel = document.createElement("button");
      cancel.type = "button";
      cancel.className = "btn";
      cancel.textContent = cancelText;

      const ok = document.createElement("button");
      ok.type = "button";
      ok.className = danger ? "btn danger-solid" : "btn primary";
      ok.textContent = okText;

      const actions = document.createElement("menu");
      actions.className = "dialog-actions";
      actions.append(cancel, ok);
      dlg.append(text, actions);

      dlg.addEventListener("close", () => {
        resolve(dlg.returnValue === "ok");
        dlg.remove();
      });
      ok.addEventListener("click", () => { dlg.returnValue = "ok"; dlg.close(); });
      cancel.addEventListener("click", () => dlg.close());

      document.body.append(dlg);
      dlg.showModal();
      ok.focus();
    });
})();
