/* Etapas del evento: 1 Planificación, 2 Preparación, 3 Montaje, 4 Desarrollo según el cliente */
(() => {
  "use strict";

  const MAIN_KEY = "organizador-eventos:v1";
  const KEY = "organizador-eventos:etapas:v1";

  /* ---------- Utilidades ---------- */

  const $ = (s) => document.querySelector(s);
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  const el = (tag, props = {}, children = []) => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) { if (k.includes("-")) node.setAttribute(k, v); else node[k] = v; }
    for (const c of [].concat(children)) {
      if (c === null || c === undefined || c === false) continue;
      node.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return node;
  };
  const on = (node, type, fn) => node.addEventListener(type, fn);
  const readJSON = (key, fallback) => {
    try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; } catch { return fallback; }
  };
  const writeJSON = (key, v) => {
    try { localStorage.setItem(key, JSON.stringify(v)); }
    catch { window.toast?.("No se pudo guardar. Revisa el espacio del navegador.", "error"); }
  };
  const eventDate = (ev) => new Date(`${ev.date}T00:00`);
  const fmtDay = (d) => d.toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

  /* ---------- Plantillas por etapa ----------
     Etapa 2 (Preparación) es un borrador de básicos: reemplázalo con tu lista real. */
  const STAGES = [
    {
      id: "plan", name: "1. Planificación", desc: "Qué evento es, cuánto cuesta y quién viene.",
      links: [["Presupuesto y catering", "catering.html"], ["Cronograma", "plan.html"]],
      groups: [
        ["Acuerdos con el cliente", [
          "Tipo de evento, fecha y hora acordadas",
          "Número de invitados confirmado",
          "Presupuesto aprobado por el cliente",
          "Indicaciones del cliente anotadas (qué quiere que pase)",
        ]],
        ["Proveedores", [
          "Catering elegido y cotizado",
          "Sonido o música elegido",
          "Fotógrafo o video elegido",
          "Lugar reservado y confirmado por escrito",
        ]],
      ],
    },
    {
      id: "prep", name: "2. Preparación", desc: "Lo que compras, confirmas y empacas antes de salir.",
      links: [["Lista de montaje", "montaje.html"], ["Catering", "catering.html"]],
      groups: [
        ["Documentos y contactos", [
          "Confirmación escrita de cada proveedor",
          "Teléfonos de proveedores y del cliente",
          "Lista final de invitados impresa",
          "Plano de mesas impreso",
          "Programa del día impreso (3 copias)",
        ]],
        ["Equipo técnico", [
          "Cables, extensiones y multicontacto",
          "Micrófono probado y con batería",
          "Bocinas y cables de conexión",
          "Música descargada (sin depender de internet)",
          "Cargadores y batería externa",
          "Tarjetas de memoria y batería de la cámara",
        ]],
        ["Cocina y bebidas", [
          "Menú confirmado, con alergias",
          "Bebidas compradas y contadas",
          "Hielo confirmado con hora de entrega",
          "Vasos, copas y vajilla contados",
          "Servilletas y mantelería contadas",
          "Cubiertos y utensilios de servicio",
        ]],
        ["Decoración y señalética", [
          "Centros de mesa",
          "Tarjetas de nombre para las mesas",
          "Letreros de entrada y baños",
          "Fondo o telón para la zona de foto",
          "Cinta adhesiva, tijeras y pegamento",
        ]],
        ["Personal y ropa", [
          "Meseros con hora de llegada confirmada",
          "Responsables con teléfono anotado",
          "Ropa de cambio para el equipo",
        ]],
        ["Dinero y seguridad", [
          "Efectivo para imprevistos y propinas",
          "Anticipos pagados y recibos guardados",
          "Botiquín y extintor revisados",
          "Números de emergencia a la mano",
        ]],
        ["Lista de salida (antes de salir de casa)", [
          "Revisé que la lista de cada categoría esté completa",
          "Llevo las llaves, el teléfono y el cargador",
          "Confirmé con el lugar la hora de llegada",
        ]],
      ],
    },
    {
      id: "montaje", name: "3. Montaje", desc: "Cómo se arma el salón antes de recibir invitados.",
      links: [["Lista de montaje", "montaje.html"], ["Mesas", "mesas.html"], ["Plano de mesas", "fotos.html"]],
      groups: [
        ["Salón", [
          "Mesas y sillas colocadas según el plano",
          "Mantelería y doblado de servilletas como se acordó",
          "Pasillo de la zona de foto despejado",
          "Baños con papel, jabón y toallas",
        ]],
        ["Sonido, luces y cocina", [
          "Sonido y micrófono probados",
          "Luces de la zona de foto probadas",
          "Área de cocina o barra organizada",
        ]],
        ["Revisión final", [
          "Recorrido completo del salón con el cliente",
          "Señalética colocada",
          "Equipo de montaje listo para recibir invitados",
        ]],
      ],
    },
    {
      id: "desarrollo", name: "4. Desarrollo del evento", desc: "Lo que pasa durante el servicio, según lo que pidió el cliente.",
      links: [["Programa del día", "plan.html"], ["En vivo", "plan.html"]],
      groups: [
        ["Recepción", [
          "Invitados recibidos y ubicados en sus mesas",
          "Bebida de bienvenida servida",
        ]],
        ["Durante el servicio", [
          "Seguir el programa del día",
          "Atender los cambios que pida el cliente (anotarlos abajo)",
          "Momento del brindis y del pastel",
          "Fotos de grupo en la zona de foto",
        ]],
        ["Cierre", [
          "Despedida y avisos de salida",
          "Revisar mesas, cocina y baños",
          "Entregar cuentas o saldos pendientes",
        ]],
      ],
      notes: true,
    },
  ];

  // Lista de cada etapa, creada desde la plantilla la primera vez
  function buildStage(stage) {
    return stage.groups.flatMap(([cat, items]) => items.map((text) => ({ id: uid(), cat, text, done: false })));
  }

  /* ---------- Estado ---------- */

  let data = readJSON(KEY, {});
  let events = [];
  let currentId = null;
  let activeStage = "prep";
  const save = () => writeJSON(KEY, data);

  function ensure(ev) {
    if (!data[ev.id]) {
      data[ev.id] = { stages: Object.fromEntries(STAGES.map((s) => [s.id, buildStage(s)])), notes: {} };
      save();
    }
    return data[ev.id];
  }

  const progressOf = (items) => ({ done: items.filter((i) => i.done).length, total: items.length });

  /* ---------- Render ---------- */

  function renderSelect() {
    const sorted = [...events].sort((a, b) => eventDate(a) - eventDate(b));
    $("#event-select").replaceChildren(...sorted.map((e) =>
      el("option", { value: e.id, textContent: `${e.title} · ${fmtDay(eventDate(e))}` })));
    if (!sorted.find((e) => e.id === currentId)) currentId = sorted[0]?.id || null;
    $("#event-select").value = currentId || "";
    return sorted.find((e) => e.id === currentId) || null;
  }

  function renderSteps(ev, state) {
    const cards = STAGES.map((s) => {
      const p = progressOf(state.stages[s.id]);
      const done = p.total && p.done === p.total;
      const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
      const btn = el("button", {
        className: "step" + (s.id === activeStage ? " active" : "") + (done ? " done" : ""),
        type: "button",
        "aria-pressed": s.id === activeStage ? "true" : "false",
      }, [
        el("strong", { textContent: s.name }),
        el("span", { className: "muted", textContent: `${p.done} de ${p.total} listos` }),
        el("div", { className: "progress" }, [el("div", { style: `width:${pct}%` })]),
      ]);
      on(btn, "click", () => { activeStage = s.id; renderAll(); });
      return btn;
    });
    $("#steps").replaceChildren(...cards);
  }

  // La etapa en curso es la primera que aún tiene pendientes
  function renderBanner(ev, state) {
    const current = STAGES.find((s) => {
      const p = progressOf(state.stages[s.id]);
      return p.done < p.total;
    });
    const box = $("#stage-banner");
    box.classList.toggle("ok", !current);
    box.replaceChildren(el("strong", {
      textContent: current
        ? `Etapa en curso: ${current.name}. ${current.desc}`
        : "Todas las etapas están completas. Evento listo para el día.",
    }));
  }

  function renderStage(ev, state) {
    const stage = STAGES.find((s) => s.id === activeStage);
    const items = state.stages[stage.id];
    const p = progressOf(items);
    const card = $("#stage-card");
    const children = [
      el("h2", { textContent: `${stage.name} · ${p.done}/${p.total}` }),
      el("p", { className: "muted", textContent: stage.desc }),
      el("div", { className: "links" }, stage.links.map(([label, href]) => el("a", { className: "btn small", href, textContent: label }))),
    ];

    const cats = [...new Set(items.map((i) => i.cat))];
    for (const cat of cats) {
      children.push(el("div", { className: "cat" }, [
        el("h3", { textContent: cat }),
        ...items.filter((i) => i.cat === cat).map((item) => {
          const cb = el("input", { type: "checkbox", checked: item.done });
          on(cb, "change", () => { item.done = cb.checked; save(); renderAll(); });
          const del = el("button", { className: "btn small danger", type: "button", textContent: "✕", title: "Quitar" });
          on(del, "click", () => { state.stages[stage.id] = items.filter((x) => x !== item); save(); renderAll(); });
          return el("div", { className: "item" + (item.done ? " done" : "") }, [cb, el("span", { className: "grow", textContent: item.text }), del]);
        }),
      ]));
    }

    // Agregar un punto propio a esta etapa
    const addInput = el("input", { type: "text", placeholder: "Agregar un punto a esta etapa", maxLength: 160 });
    const addBtn = el("button", { className: "btn small", type: "button", textContent: "Agregar" });
    on(addBtn, "click", () => {
      const text = addInput.value.trim();
      if (!text) return;
      items.push({ id: uid(), cat: "Mis puntos", text, done: false });
      save(); renderAll();
    });
    children.push(el("div", { className: "add" }, [addInput, addBtn]));

    // Indicaciones del cliente (desarrollo del evento)
    if (stage.notes) {
      const area = el("textarea", { className: "note", placeholder: "Ej.: quiere el brindis antes del postre; música suave durante la cena…", maxLength: 1000, "aria-label": "Indicaciones del cliente" });
      area.value = state.notes[stage.id] || "";
      on(area, "change", () => { state.notes[stage.id] = area.value.trim(); save(); });
      children.push(el("div", { className: "cat" }, [el("h3", { textContent: "Indicaciones del cliente" }), area]));
    }

    if (stage.id === "prep") {
      children.push(el("div", { className: "draft muted", style: "margin-top:12px" }, [
        "Esta lista es una plantilla: reemplázala con tu lista de básicos para que la app la use en los siguientes eventos.",
      ]));
    }

    card.replaceChildren(...children);
  }

  function renderAll() {
    events = readJSON(MAIN_KEY, []);
    const ev = renderSelect();
    $("#empty").classList.toggle("hidden", !!ev);
    $("#content").classList.toggle("hidden", !ev);
    if (!ev) return;
    $("#event-info").textContent = `${fmtDay(eventDate(ev))}${ev.time ? " · " + ev.time : ""}`;
    const state = ensure(ev);
    renderBanner(ev, state);
    renderSteps(ev, state);
    renderStage(ev, state);
  }

  on($("#event-select"), "change", (e) => { currentId = e.target.value; renderAll(); });

  renderAll();
})();
