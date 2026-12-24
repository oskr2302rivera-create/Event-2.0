/* Navegación común: inserta una barra con las pantallas principales y marca la actual */
(() => {
  "use strict";

  const PAGES = [
    { href: "index.html", label: "Eventos" },
    { href: "etapas.html", label: "Etapas" },
    { href: "plan.html", label: "Cronograma" },
    { href: "montaje.html", label: "Montaje" },
    { href: "catering.html", label: "Catering" },
    { href: "mesas.html", label: "Mesas" },
    { href: "fotos.html", label: "Plano de mesas" },
  ];

  const current = (location.pathname.split("/").pop() || "index.html");
  const header = document.querySelector("header.topbar");
  if (!header) return;

  const nav = document.createElement("nav");
  nav.className = "mainnav";
  nav.setAttribute("aria-label", "Principal");
  // Capitán: solo Eventos y Etapas (preparación)
  const capitan = localStorage.getItem("organizador-eventos:role") === "capitan";
  for (const p of PAGES.filter((x) => !capitan || x.href === "index.html" || x.href === "etapas.html")) {
    const a = document.createElement("a");
    a.href = p.href;
    a.textContent = p.label;
    if (p.href === current) {
      a.className = "active";
      a.setAttribute("aria-current", "page");
    }
    nav.append(a);
  }
  header.insertAdjacentElement("afterend", nav);

  // Funcionamiento sin conexión (solo se activa en http/https, no al abrir el archivo directamente)
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register("sw.js").catch(() => { /* sin soporte: la app sigue funcionando en línea */ });
  }
})();
