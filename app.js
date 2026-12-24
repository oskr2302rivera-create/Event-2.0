/* Madeira Eventos — lógica de la aplicación (sin dependencias) */
(() => {
  "use strict";

  const STORAGE_KEY = "organizador-eventos:v1";

  /* Plantilla de necesidades de un evento, agrupada por área */
  const NEEDS_TEMPLATE = {
    "Lugar y logística": [
      "Reservar el lugar", "Confirmar fecha y horario con el lugar", "Plano del salón",
      "Permisos o licencias necesarias", "Transporte o estacionamiento", "Baños y accesibilidad",
    ],
    "Invitados": [
      "Lista de invitados final", "Enviar invitaciones", "Recibir confirmaciones (RSVP)",
      "Control de acceso / check-in", "Tarjetas o nombres para las mesas", "Dietas y alergias anotadas",
    ],
    "Mesas y decoración": [
      "Distribución de mesas aprobada", "Manteles, sillas y vajilla", "Centros de mesa",
      "Iluminación ambiental", "Fondo o zona para fotos", "Señalética (entrada, baños)",
    ],
    "Comida y bebida": [
      "Menú definido", "Contratar catering", "Bebidas y hielo", "Agua para los invitados",
      "Pastel o postre", "Servicio de meseros",
    ],
    "Audio y entretenimiento": [
      "Sistema de sonido y micrófono", "Playlist o música", "DJ o músicos confirmados",
      "Programa / agenda del evento", "Animador o actividades",
    ],
    "Fotografía y video": [
      "Fotógrafo / videógrafo contratado", "Lista de fotos clave (shot list)",
      "Zona de fotos con buena luz", "Baterías y tarjetas de memoria", "Luz de respaldo",
    ],
    "Seguridad y salud": [
      "Botiquín de primeros auxilios", "Extintor a la vista", "Seguro del evento",
      "Responsable de seguridad asignado", "Plan de emergencia y salidas",
    ],
    "Pagos y contratos": [
      "Presupuesto aprobado", "Proveedores y contratos firmados", "Anticipos pagados",
      "Facturas y recibos guardados",
    ],
    "Después del evento": [
      "Agradecimientos enviados", "Fotos compartidas con invitados", "Cierre de pagos a proveedores",
      "Encuesta de satisfacción", "Balance: lo que salió bien y lo que mejorar",
    ],
  };

  /* ---------- Estado y persistencia ---------- */

  let events = load();
  let editingId = null;
  let viewingId = null;

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const data = raw ? JSON.parse(raw) : [];
      return Array.isArray(data) ? data : [];
    } catch (err) {
      console.warn("No se pudieron cargar los eventos:", err);
      return [];
    }
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(events));
    } catch (err) {
      window.toast?.("No se pudo guardar. Revisa el espacio del navegador.", "error");
      console.error(err);
    }
  }

  const uid = () =>
    (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

  function buildNeeds() {
    return Object.entries(NEEDS_TEMPLATE).flatMap(([category, items]) =>
      items.map((text) => ({ id: uid(), category, text, done: false }))
    );
  }

  // Migración: eventos guardados antes de existir la lista de necesidades
  if (events.some((e) => !e.needs)) {
    events = events.map((e) => (e.needs ? e : { ...e, needs: buildNeeds() }));
    save();
  }

  /* ---------- Utilidades ---------- */

  const $ = (sel) => document.querySelector(sel);
  const el = (tag, props = {}, children = []) => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) { if (k.includes("-")) node.setAttribute(k, v); else node[k] = v; }
    for (const c of [].concat(children)) {
      if (c === null || c === undefined || c === false) continue;
      node.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return node;
  };

  const toLines = (text) =>
    text.split("\n").map((s) => s.trim()).filter(Boolean);

  function eventDateTime(ev) {
    return new Date(`${ev.date}T${ev.time || "23:59"}`);
  }

  function isPast(ev) {
    return eventDateTime(ev) < new Date();
  }

  function fmtDate(ev) {
    const d = new Date(`${ev.date}T${ev.time || "12:00"}`);
    const opts = { weekday: "short", day: "numeric", month: "short", year: "numeric" };
    const datePart = d.toLocaleDateString("es-ES", opts);
    return ev.time ? `${datePart} · ${ev.time}` : datePart;
  }

  const fmtMoney = (n) =>
    typeof n === "number" && !isNaN(n)
      ? n.toLocaleString("es-ES", { style: "currency", currency: "EUR" })
      : "";

  function sortByDate(list) {
    return [...list].sort((a, b) => eventDateTime(a) - eventDateTime(b));
  }

  /* ---------- Render: estadísticas y filtros ---------- */

  function renderCategories() {
    const select = $("#filter-category");
    const current = select.value;
    const cats = [...new Set(events.map((e) => e.category).filter(Boolean))].sort();

    select.replaceChildren(
      el("option", { value: "", textContent: "Todas las categorías" }),
      ...cats.map((c) => el("option", { value: c, textContent: c }))
    );
    select.value = cats.includes(current) ? current : "";

    $("#category-list").replaceChildren(...cats.map((c) => el("option", { value: c })));
  }

  function renderStats() {
    const upcoming = events.filter((e) => !isPast(e));
    const next = sortByDate(upcoming)[0];
    const totalGuests = events.reduce((n, e) => n + (e.guests?.length || 0), 0);
    const totalBudget = events.reduce((n, e) => n + (Number(e.budget) || 0), 0);

    $("#stats").replaceChildren(
      statBox(events.length, "Eventos totales"),
      statBox(upcoming.length, "Próximos"),
      statBox(next ? next.title : "—", "Siguiente evento"),
      statBox(totalGuests, "Invitados"),
      statBox(fmtMoney(totalBudget) || "0 €", "Presupuesto total")
    );
  }

  function statBox(value, label) {
    return el("div", { className: "stat" }, [
      el("strong", { textContent: value, title: String(value) }),
      el("span", { textContent: label }),
    ]);
  }

  /* ---------- Render: lista de eventos ---------- */

  function filtered() {
    const q = $("#search").value.trim().toLowerCase();
    const cat = $("#filter-category").value;
    const time = $("#filter-time").value;

    return sortByDate(events).filter((e) => {
      if (cat && e.category !== cat) return false;
      if (time === "upcoming" && isPast(e)) return false;
      if (time === "past" && !isPast(e)) return false;
      if (q) {
        const hay = [e.title, e.location, e.description, e.category]
          .filter(Boolean).join(" ").toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderList() {
    const list = filtered();
    const container = $("#events");
    container.replaceChildren(...list.map(eventCard));
    $("#empty").classList.toggle("hidden", list.length > 0);
  }

  function eventCard(ev) {
    const guests = ev.guests?.length || 0;
    const cap = Number(ev.capacity) || 0;
    const pct = cap ? Math.min(100, Math.round((guests / cap) * 100)) : 0;

    const children = [
      el("h3", { textContent: ev.title }),
      el("div", { className: "meta", textContent: fmtDate(ev) }),
    ];
    if (ev.location) children.push(el("div", { className: "meta", textContent: `📍 ${ev.location}` }));
    if (ev.category) children.push(el("span", { className: "badge", textContent: ev.category }));
    if (cap) {
      children.push(
        el("div", { className: "meta", textContent: `${guests} / ${cap} invitados` }),
        el("div", { className: "progress" }, [
          el("div", { style: `width:${pct}%` }),
        ])
      );
    } else {
      children.push(el("div", { className: "meta", textContent: `${guests} invitados` }));
    }

    const card = el("article", {
      className: "event-card" + (isPast(ev) ? " past" : ""),
      tabIndex: 0,
      role: "button",
    }, children);
    card.addEventListener("click", () => openDetail(ev.id));
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openDetail(ev.id); }
    });
    return card;
  }

  function renderAll() {
    renderCategories();
    renderStats();
    renderList();
  }

  /* ---------- Crear / editar ---------- */

  function openForm(id = null) {
    editingId = id;
    const form = $("#form-event");
    form.reset();
    const ev = id ? events.find((e) => e.id === id) : null;

    $("#form-title").textContent = ev ? "Editar evento" : "Nuevo evento";

    if (ev) {
      form.title.value = ev.title || "";
      form.date.value = ev.date || "";
      form.time.value = ev.time || "";
      form.location.value = ev.location || "";
      form.category.value = ev.category || "";
      form.capacity.value = ev.capacity ?? "";
      form.budget.value = ev.budget ?? "";
      form.description.value = ev.description || "";
      form.guests.value = (ev.guests || []).join("\n");
      form.tasks.value = (ev.tasks || []).map((t) => t.text).join("\n");
    } else {
      form.date.value = new Date().toISOString().slice(0, 10);
    }
    $("#dialog-event").showModal();
    form.title.focus();
  }

  function handleSubmit(e) {
    e.preventDefault();
    const f = e.target;
    const existing = editingId ? events.find((x) => x.id === editingId) : null;

    const prevTasks = existing?.tasks || [];
    const tasks = toLines(f.tasks.value).map((text) => {
      const prev = prevTasks.find((t) => t.text === text);
      return { text, done: prev ? prev.done : false };
    });

    const data = {
      id: existing?.id || uid(),
      title: f.title.value.trim(),
      date: f.date.value,
      time: f.time.value,
      location: f.location.value.trim(),
      category: f.category.value.trim(),
      capacity: f.capacity.value === "" ? null : Math.max(0, parseInt(f.capacity.value, 10)),
      budget: f.budget.value === "" ? null : Number(f.budget.value),
      description: f.description.value.trim(),
      guests: toLines(f.guests.value),
      tasks,
      needs: existing?.needs || buildNeeds(),
      createdAt: existing?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    if (existing) {
      events = events.map((x) => (x.id === existing.id ? data : x));
    } else {
      events.push(data);
    }

    save();
    $("#dialog-event").close();
    renderAll();
    if (viewingId === data.id) openDetail(data.id);
  }

  /* ---------- Detalle ---------- */

  function openDetail(id) {
    const ev = events.find((e) => e.id === id);
    if (!ev) return;
    viewingId = id;

    const cap = Number(ev.capacity) || 0;
    const guests = ev.guests || [];
    const tasks = ev.tasks || [];
    const doneCount = tasks.filter((t) => t.done).length;

    const content = el("div", {}, [
      el("h2", { textContent: ev.title }),
      el("div", { className: "meta", textContent: fmtDate(ev) }),
      ev.location ? el("div", { className: "meta", textContent: `📍 ${ev.location}` }) : null,
      ev.category ? el("span", { className: "badge", textContent: ev.category }) : null,
      ev.budget != null ? el("div", { className: "meta", textContent: `💶 Presupuesto: ${fmtMoney(ev.budget)}` }) : null,
      ev.description ? el("p", { className: "desc", textContent: ev.description }) : null,

      el("h4", { textContent: `Invitados (${guests.length}${cap ? ` / ${cap}` : ""})` }),
      guests.length
        ? el("ul", {}, guests.map((g) => el("li", { textContent: g })))
        : el("div", { className: "meta", textContent: "Sin invitados todavía." }),

      el("h4", { textContent: `Tareas (${doneCount}/${tasks.length})` }),
      tasks.length
        ? el("div", {}, tasks.map((t, i) => {
            const cb = el("input", { type: "checkbox", checked: t.done });
            cb.addEventListener("change", () => toggleTask(ev.id, i, cb.checked));
            return el("label", { className: "task-list-item" + (t.done ? " task-done" : "") }, [
              cb,
              el("span", { textContent: t.text, className: t.done ? "task-done" : "" }),
            ]);
          }))
        : el("div", { className: "meta", textContent: "Sin tareas." }),

      ...needsSection(ev),
    ]);

    $("#detail-content").replaceChildren(content);
    $("#dialog-detail").showModal();
  }

  function toggleTask(id, index, done) {
    events = events.map((ev) => {
      if (ev.id !== id) return ev;
      const tasks = ev.tasks.map((t, i) => (i === index ? { ...t, done } : t));
      return { ...ev, tasks, updatedAt: new Date().toISOString() };
    });
    save();
    renderAll();
    openDetail(id);
  }

  /* Lista de necesidades agrupada por área, con progreso */
  function needsSection(ev) {
    const needs = ev.needs || [];
    if (!needs.length) return [];
    const done = needs.filter((n) => n.done).length;
    const pct = Math.round((done / needs.length) * 100);

    const groups = {};
    for (const n of needs) (groups[n.category] ||= []).push(n);

    return [
      el("h4", { textContent: `Necesidades del evento (${done}/${needs.length} · ${pct}%)` }),
      el("div", { className: "progress" }, [el("div", { style: `width:${pct}%` })]),
      ...Object.entries(groups).map(([category, items]) => {
        const groupDone = items.filter((n) => n.done).length;
        return el("details", { className: "need-group", open: groupDone < items.length }, [
          el("summary", { textContent: `${category} (${groupDone}/${items.length})` }),
          ...items.map((n) => {
            const cb = el("input", { type: "checkbox", checked: n.done });
            cb.addEventListener("change", () => toggleNeed(ev.id, n.id, cb.checked));
            return el("label", { className: "task-list-item" }, [
              cb,
              el("span", { textContent: n.text, className: n.done ? "task-done" : "" }),
            ]);
          }),
        ]);
      }),
    ];
  }

  function toggleNeed(eventId, needId, done) {
    events = events.map((ev) => {
      if (ev.id !== eventId) return ev;
      const needs = (ev.needs || []).map((n) => (n.id === needId ? { ...n, done } : n));
      return { ...ev, needs, updatedAt: new Date().toISOString() };
    });
    save();
    renderList();
    openDetail(eventId);
  }

  async function deleteCurrent() {
    const ev = events.find((e) => e.id === viewingId);
    if (!ev) return;
    const ok = await window.confirmAsk(`¿Eliminar "${ev.title}"? Esta acción no se puede deshacer.`, { okText: "Eliminar", danger: true });
    if (!ok) return;
    events = events.filter((e) => e.id !== viewingId);
    viewingId = null;
    save();
    $("#dialog-detail").close();
    renderAll();
  }

  function duplicateCurrent() {
    const ev = events.find((e) => e.id === viewingId);
    if (!ev) return;
    const copy = {
      ...structuredClone(ev),
      id: uid(),
      title: `${ev.title} (copia)`,
      tasks: (ev.tasks || []).map((t) => ({ ...t, done: false })),
      needs: (ev.needs || []).map((n) => ({ ...n, id: uid(), done: false })),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    events.push(copy);
    save();
    $("#dialog-detail").close();
    renderAll();
    openForm(copy.id);
  }

  /* ---------- Exportar / importar ---------- */

  function exportJSON() {
    const blob = new Blob([JSON.stringify(events, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = el("a", {
      href: url,
      download: `eventos-${new Date().toISOString().slice(0, 10)}.json`,
    });
    document.body.append(a);
    a.click();
    a.remove();
    try { localStorage.setItem("organizador-eventos:last-export", String(Date.now())); } catch { /* sin almacenamiento */ }
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function importJSON(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        if (!Array.isArray(data)) throw new Error("El archivo no contiene una lista de eventos.");
        const valid = data.filter((e) => e && typeof e.title === "string" && typeof e.date === "string");
        const byId = new Map(events.map((e) => [e.id, e]));
        for (const e of valid) byId.set(e.id || uid(), { ...e, id: e.id || uid() });
        events = [...byId.values()];
        save();
        renderAll();
        window.toast?.(`Importados ${valid.length} eventos.`, "success");
      } catch (err) {
        window.toast?.("No se pudo importar: " + err.message, "error");
      }
    };
    reader.readAsText(file);
  }

  /* ---------- Eventos de la interfaz ---------- */

  function bind() {
    $("#btn-new").addEventListener("click", () => openForm());
    $("#form-event").addEventListener("submit", handleSubmit);
    $("#btn-cancel").addEventListener("click", () => $("#dialog-event").close());
    $("#btn-close-detail").addEventListener("click", () => $("#dialog-detail").close());
    $("#btn-edit").addEventListener("click", () => {
      $("#dialog-detail").close();
      openForm(viewingId);
    });
    $("#btn-delete").addEventListener("click", deleteCurrent);
    $("#btn-duplicate").addEventListener("click", duplicateCurrent);

    $("#search").addEventListener("input", renderList);
    $("#filter-category").addEventListener("change", renderList);
    $("#filter-time").addEventListener("change", renderList);

    $("#btn-export").addEventListener("click", exportJSON);
    $("#file-import").addEventListener("change", (e) => {
      const file = e.target.files[0];
      if (file) importJSON(file);
      e.target.value = "";
    });

    // Atajo: Ctrl/Cmd + N
    document.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "n") {
        e.preventDefault();
        openForm();
      }
    });

    // Actualiza estados "pasado / próximo" cada minuto
    setInterval(renderAll, 60_000);
  }

  bind();
  renderAll();
})();
