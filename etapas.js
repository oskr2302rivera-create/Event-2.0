/* Etapas del evento: 1 Planificación, 2 Preparación (lista fija editable), 3 Montaje, 4 Desarrollo según el cliente */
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

  /* ---------- Lista fija de preparación (lista de básicos) ----------
     Se copia a cada evento nuevo. Los puntos que agregues se guardan aquí para los siguientes eventos. */
  const PREP_LIST = [
    ["Cristalería", [
      ["Vasos"], ["Copa de agua"], ["Copa de brindis"], ["Platos"],
      ["Paila de postres"], ["Paila de café con su taza"], ["Bol para las entradas"],
    ]],
    ["Cubiertos", [
      ["Cuchillos"], ["Tenedores"], ["Cucharas"],
    ]],
    ["Implementos del bar", [
      ["Pala de hielo"], ["Picador de hielo"], ["Hieleras"], ["Bailarina (confirmar nombre)"],
      ["Limones", "si hay tragos"], ["Hierbabuena", "si hay tragos"],
    ]],
    ["Implementos de cocina", [
      ["Chafín"], ["Salsero"], ["Boleadora"],
    ]],
    ["Cajas de suministros", [
      ["Café"], ["Azúcar"], ["Bolsas de basura"], ["Bolsas para guardar comida sobrante"],
      ["Desechables para los clientes"], ["Palillos"], ["Crostines"], ["Tijera"], ["Tenaza"],
      ["Sal"], ["Guantes negros"], ["Guantes de bar"], ["Removedores"], ["Tabla de picar"],
      ["Cuchillos"], ["Cucharón"],
    ]],
    ["Manteles y equipo", [
      ["Manteles del bar"], ["Manteles para mesa de pastel"], ["Manteles para cocina"],
      ["Cafetera"], ["Cofre de sobres"], ["Espejo de bienvenida"], ["Calentador de agua para té"],
    ]],
    ["Montaje de centro de mesas", [
      ["Cilindro"], ["Velas"], ["Tendido"], ["Gazebo"], ["Basurero"],
    ]],
    ["Mesas", [
      ["Mesas para montaje de preparación", "cantidad"], ["Mesas coteleras", "cantidad"],
    ]],
  ];

  function defaultPrepList() {
    return PREP_LIST.flatMap(([cat, items]) => items.map(([text, note]) => ({
      id: uid(), cat, text: note ? `${text} (${note})` : text, qty: "",
    })));
  }

  /* ---------- Otras etapas (plantillas) ---------- */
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
      groups: [],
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

  const buildStage = (stage) =>
    stage.groups.flatMap(([cat, items]) => items.map((text) => ({ id: uid(), cat, text, qty: "", done: false })));

  /* ---------- Estado ---------- */

  let data = readJSON(KEY, {});
  if (!Array.isArray(data.masterPrep)) data.masterPrep = defaultPrepList();
  let events = [];
  let currentId = null;
  let activeStage = "prep";
  const capitanOnly = localStorage.getItem("organizador-eventos:role") === "capitan";
  let role = capitanOnly ? "capitan" : (data.role || "planificador");
  const save = () => writeJSON(KEY, data);

  function ensure(ev) {
    if (!data[ev.id]) {
      const stages = {};
      for (const s of STAGES) {
        stages[s.id] = s.id === "prep"
          ? data.masterPrep.map((m) => ({ id: uid(), cat: m.cat, text: m.text, qty: m.qty || "", done: false }))
          : buildStage(s);
      }
      data[ev.id] = { stages, notes: {} };
      save();
    }
    return data[ev.id];
  }

  const progressOf = (items) => ({ done: items.filter((i) => i.done).length, total: items.length });
  const categoriesOfMaster = () => [...new Set(data.masterPrep.map((m) => m.cat))];

  /* ---------- Render ---------- */

  function renderSelect() {
    const sorted = [...events].sort((a, b) => eventDate(a) - eventDate(b));
    $("#event-select").replaceChildren(...sorted.map((e) =>
      el("option", { value: e.id, textContent: `${e.title} · ${fmtDay(eventDate(e))}` })));
    if (!sorted.find((e) => e.id === currentId)) currentId = sorted[0]?.id || null;
    $("#event-select").value = currentId || "";
    return sorted.find((e) => e.id === currentId) || null;
  }

  function renderSteps(state) {
    const cards = STAGES.filter((s) => !capitanOnly || s.id === "prep").map((s) => {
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
  function renderBanner(state) {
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

  function itemRow(stage, items, item, state) {
    const cb = el("input", { type: "checkbox", checked: item.done });
    on(cb, "change", () => { item.done = cb.checked; save(); renderAll(); });
    const children = [cb, el("span", { className: "grow", textContent: item.text })];
    if (stage.id === "prep") {
      const qty = el("input", { type: "text", value: item.qty || "", placeholder: "Cantidad", maxLength: 30, className: "qty", "aria-label": `Cantidad de ${item.text}` });
      on(qty, "change", () => { item.qty = qty.value.trim(); save(); });
      children.push(qty);
    }
    if (stage.id === "prep" && role === "capitan") {
      const owner = el("input", { type: "text", value: item.owner || "", placeholder: "Responsable", maxLength: 40, className: "qty", "aria-label": `Responsable de ${item.text}` });
      on(owner, "change", () => { item.owner = owner.value.trim(); save(); });
      const fail = el("button", { className: "btn small" + (item.failed ? " danger" : ""), type: "button", textContent: item.failed ? "No se pudo ✓" : "No se pudo" });
      on(fail, "click", () => { item.failed = !item.failed; if (item.failed) item.done = false; save(); renderAll(); });
      children.push(owner, fail);
    }
    const del = el("button", { className: "btn small danger", type: "button", textContent: "✕", title: "Quitar de este evento" });
    on(del, "click", () => { state.stages[stage.id] = items.filter((x) => x !== item); save(); renderAll(); });
    children.push(del);
    return el("div", { className: "item" + (item.done ? " done" : "") }, children);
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
        ...items.filter((i) => i.cat === cat).map((item) => itemRow(stage, items, item, state)),
      ]));
    }

    if (stage.id === "prep") {
      children.push(...prepTools(ev, state, items));
      if (role === "capitan") children.push(captainPanel(ev, items));
    } else {
      children.push(addPointForm(stage, items, state));
    }

    // Indicaciones del cliente (desarrollo del evento)
    if (stage.notes) {
      const area = el("textarea", { className: "note", placeholder: "Ej.: quiere el brindis antes del postre; música suave durante la cena…", maxLength: 1000, "aria-label": "Indicaciones del cliente" });
      area.value = state.notes[stage.id] || "";
      on(area, "change", () => { state.notes[stage.id] = area.value.trim(); save(); });
      children.push(el("div", { className: "cat" }, [el("h3", { textContent: "Indicaciones del cliente" }), area]));
    }

    card.replaceChildren(...children);
  }

  // Agregar un punto a una etapa (no preparación)
  function addPointForm(stage, items, state) {
    const addInput = el("input", { type: "text", placeholder: "Agregar un punto a esta etapa", maxLength: 160 });
    const addBtn = el("button", { className: "btn small", type: "button", textContent: "Agregar" });
    on(addBtn, "click", () => {
      const text = addInput.value.trim();
      if (!text) return;
      items.push({ id: uid(), cat: "Mis puntos", text, qty: "", done: false });
      save(); renderAll();
    });
    return el("div", { className: "add" }, [addInput, addBtn]);
  }

  // Herramientas de preparación: agregar, guardar para próximos eventos, traer y reiniciar
  function prepTools(ev, state, items) {
    const cats = [...new Set([...categoriesOfMaster(), "Otra"])];
    const catSel = el("select", {}, cats.map((c) => el("option", { value: c, textContent: c })));
    const otherInput = el("input", { type: "text", placeholder: "Nombre de la categoría", maxLength: 60, style: "display:none" });
    on(catSel, "change", () => { otherInput.style.display = catSel.value === "Otra" ? "" : "none"; });
    const textInput = el("input", { type: "text", placeholder: "Nuevo punto (ej. Hielera grande)", maxLength: 120 });
    const qtyInput = el("input", { type: "text", placeholder: "Cantidad (opcional)", maxLength: 30, style: "max-width:160px" });
    const keep = el("input", { type: "checkbox", checked: true });
    const addBtn = el("button", { className: "btn primary small", type: "button", textContent: "Agregar" });
    on(addBtn, "click", () => {
      const text = textInput.value.trim();
      if (!text) return;
      const cat = catSel.value === "Otra" ? (otherInput.value.trim() || "Otras cosas") : catSel.value;
      const qty = qtyInput.value.trim();
      items.push({ id: uid(), cat, text, qty, done: false });
      if (keep.checked && !data.masterPrep.some((m) => m.text === text && m.cat === cat)) {
        data.masterPrep.push({ id: uid(), cat, text, qty: "" });
      }
      save(); renderAll();
    });

    const syncBtn = el("button", { className: "btn small", type: "button", textContent: "Traer puntos nuevos de la lista fija" });
    on(syncBtn, "click", () => {
      let added = 0;
      for (const m of data.masterPrep) {
        if (!items.some((i) => i.text === m.text && i.cat === m.cat)) {
          items.push({ id: uid(), cat: m.cat, text: m.text, qty: m.qty || "", done: false });
          added++;
        }
      }
      save();
      window.toast?.(added ? `Se agregaron ${added} punto(s) de la lista fija.` : "Este evento ya tiene todos los puntos de la lista fija.", added ? "success" : "info");
      renderAll();
    });

    const resetBtn = el("button", { className: "btn small danger", type: "button", textContent: "Reiniciar preparación con la lista fija" });
    on(resetBtn, "click", async () => {
      const ok = await window.confirmAsk("¿Reemplazar la preparación de este evento por la lista fija? Se pierden los cambios hechos aquí.", { okText: "Reemplazar", danger: true });
      if (!ok) return;
      state.stages.prep = data.masterPrep.map((m) => ({ id: uid(), cat: m.cat, text: m.text, qty: m.qty || "", done: false }));
      save(); renderAll();
    });

    // Lista fija: se ve y se puede quitar cada punto para próximos eventos
    const masterBox = el("div", {}, data.masterPrep.map((m) => {
      const del = el("button", { className: "btn small danger", type: "button", textContent: "✕", title: "Quitar de la lista fija" });
      on(del, "click", () => { data.masterPrep = data.masterPrep.filter((x) => x !== m); save(); renderAll(); });
      return el("div", { className: "item" }, [el("span", { className: "grow", textContent: `${m.text} · ${m.cat}` }), del]);
    }));

    return [
      el("div", { className: "cat" }, [
        el("h3", { textContent: "Agregar a la preparación" }),
        el("div", { className: "add" }, [textInput, catSel, otherInput, qtyInput]),
        el("label", { className: "check muted", style: "display:flex;gap:6px;align-items:center;margin-top:8px" }, [keep, "Guardar también en la lista fija (para próximos eventos)"]),
        el("div", { className: "add" }, [addBtn]),
      ]),
      el("div", { className: "row", style: "margin-top:12px;gap:8px" }, [syncBtn, resetBtn]),
      el("details", { style: "margin-top:12px" }, [
        el("summary", { textContent: `Lista fija de preparación (${data.masterPrep.length} puntos)` }),
        el("p", { className: "muted", textContent: "Se copia a cada evento nuevo. Quita aquí lo que ya no necesites." }),
        masterBox,
      ]),
    ];
  }

  const REVIEWER = "2016oscarm@gmail.com";
  const REVIEW_LABEL = { pendiente: "Sin enviar", en_revision: "En revisión", validada: "Validada", confirmada: "Confirmada" };

  function reviewOf(ev) {
    data[ev.id].review ||= { status: "pendiente" };
    return data[ev.id].review;
  }

  function reviewBody(ev, items) {
    const lines = [
      `Preparación lista para revisar: ${ev.title} (${fmtDay(eventDate(ev))})`,
      `Revisa y confirma antes de cargar. Abre Madeira Eventos > Etapas > 2. Preparación.`,
      "",
    ];
    for (const cat of [...new Set(items.map((i) => i.cat))]) {
      lines.push(cat.toUpperCase());
      for (const i of items.filter((x) => x.cat === cat)) {
        const st = i.failed ? "NO SE PUDO" : i.done ? "listo" : "PENDIENTE";
        lines.push(`  [${st}] ${i.text}${i.qty ? " — " + i.qty : ""}${i.owner ? " · " + i.owner : ""}`);
      }
      lines.push("");
    }
    return lines.join("\n");
  }

  // Revisión antes de cargar: editar, validar y confirmar todo lo preparado
  function reviewPanel(ev, items) {
    const rev = reviewOf(ev);
    const setStatus = (status) => { rev.status = status; rev[status + "At"] = new Date().toISOString(); save(); renderAll(); };
    const head = el("div", { className: "row", style: "gap:8px;flex-wrap:wrap" }, [
      el("strong", { textContent: `Estado: ${REVIEW_LABEL[rev.status]}` }),
      el("button", { className: "btn small", type: "button", textContent: "Validar", onclick: () => setStatus("validada") }),
      el("button", { className: "btn small primary", type: "button", textContent: "Confirmar", onclick: () => setStatus("confirmada") }),
      el("button", { className: "btn small", type: "button", textContent: "Volver a editar", onclick: () => setStatus("pendiente") }),
    ]);
    const rows = items.map((item) => {
      const text = el("input", { type: "text", value: item.text, maxLength: 160, "aria-label": "Editar punto" });
      on(text, "change", () => { item.text = text.value.trim() || item.text; save(); renderAll(); });
      const qty = el("input", { type: "text", value: item.qty || "", placeholder: "Cantidad", maxLength: 30, className: "qty", "aria-label": "Editar cantidad" });
      on(qty, "change", () => { item.qty = qty.value.trim(); save(); });
      const owner = el("input", { type: "text", value: item.owner || "", placeholder: "Responsable", maxLength: 40, className: "qty", "aria-label": "Editar responsable" });
      on(owner, "change", () => { item.owner = owner.value.trim(); save(); });
      const state = item.failed ? "No se pudo" : item.done ? "Listo" : "Pendiente";
      return el("div", { className: "item" }, [
        el("div", { className: "grow" }, [text, el("div", { className: "row", style: "gap:6px" }, [qty, owner, el("span", { className: "muted", textContent: state })])]),
      ]);
    });
    return el("div", { className: "cat" }, [
      el("h3", { textContent: "Revisión antes de cargar" }),
      head,
      el("p", { className: "muted", textContent: `Notificación para ${REVIEWER}. Edita cualquier punto aquí antes de validar.` }),
      ...rows,
    ]);
  }

  // Cierre de preparación (vista capitán): resumen de pendientes y envío por correo
  function captainPanel(ev, items) {
    const pending = items.filter((i) => !i.done && !i.failed);
    const failed = items.filter((i) => i.failed);
    const line = (i) => `- ${i.text}${i.qty ? " (" + i.qty + ")" : ""}${i.owner ? " · " + i.owner : ""}`;
    const body = [
      `Cierre de preparación: ${ev.title} (${fmtDay(eventDate(ev))})`,
      `Listo: ${items.length - pending.length - failed.length} de ${items.length}`,
      "",
      "PENDIENTES:",
      ...(pending.length ? pending.map(line) : ["(ninguno)"]),
      "",
      "NO SE PUDO PREPARAR:",
      ...(failed.length ? failed.map(line) : ["(ninguno)"]),
    ].join("\n");

    const mailTo = el("input", { type: "email", placeholder: "Correo del revisor", value: data.emailTo || REVIEWER, maxLength: 120, "aria-label": "Correo del revisor" });
    on(mailTo, "change", () => { data.emailTo = mailTo.value.trim(); save(); });
    const sendBtn = el("a", { className: "btn primary small", href: "#", textContent: "Preparación terminada: enviar a revisión" });
    on(sendBtn, "click", (e) => {
      const to = mailTo.value.trim();
      if (!to) { e.preventDefault(); window.toast?.("Escribe un correo primero.", "error"); return; }
      const rev = reviewOf(ev);
      rev.status = "en_revision"; rev.sentAt = new Date().toISOString(); save();
      sendBtn.href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent("Revisar preparación: " + ev.title)}&body=${encodeURIComponent(reviewBody(ev, items))}`;
      setTimeout(renderAll, 0);
    });
    const preview = el("textarea", { className: "note", readOnly: true, rows: 10, "aria-label": "Resumen del cierre" });
    preview.value = body;

    return el("div", { className: "cat" }, [
      el("h3", { textContent: "Cierre de preparación (capitán)" }),
      el("p", { className: "muted", textContent: `${pending.length} pendiente(s) y ${failed.length} que no se pudo preparar.` }),
      el("div", { className: "add" }, [mailTo, sendBtn]),
      preview,
      ...(reviewOf(ev).status !== "pendiente" ? [reviewPanel(ev, items)] : []),
    ]);
  }

  function renderAll() {
    events = readJSON(MAIN_KEY, []);
    const ev = renderSelect();
    $("#empty").classList.toggle("hidden", !!ev);
    $("#content").classList.toggle("hidden", !ev);
    if (!ev) return;
    $("#event-info").textContent = `${fmtDay(eventDate(ev))}${ev.time ? " · " + ev.time : ""}`;
    const state = ensure(ev);
    if (capitanOnly) {
      activeStage = "prep";
      $("#role").hidden = true;
      document.querySelector('label[for="role"]').hidden = true;
    }
    renderBanner(state);
    renderSteps(state);
    renderStage(ev, state);
  }

  on($("#event-select"), "change", (e) => { currentId = e.target.value; renderAll(); });
  on($("#role"), "change", (e) => { role = e.target.value; data.role = role; save(); renderAll(); });
  $("#role").value = role;

  renderAll();
})();
