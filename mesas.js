/* Montaje de mesas y distribución de invitados: asignación con control de capacidad y plano exportable */
(() => {
  "use strict";

  const MAIN_KEY = "organizador-eventos:v1";
  const CAT_KEY = "organizador-eventos:catering:v1";
  const KEY = "organizador-eventos:mesas:v1";

  const FOLDS = ["Sobre", "Bolsa para cubiertos", "Abanico", "Corbata", "Triángulo", "Rosa", "Tulipán", "Ninguno"];
  const CLOTHS = ["Blanco", "Marfil", "Gris", "Negro", "De color (indicar)"];
  const SHAPES = ["Redonda", "Rectangular", "Cuadrada"];

  const $ = (s) => document.querySelector(s);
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
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

  let all = readJSON(KEY, {});
  let events = [];
  let currentId = null;
  const save = () => writeJSON(KEY, all);

  // Configuración por evento. Las mesas se crean a partir de los invitados y las sillas por mesa.
  function cfgFor(ev) {
    if (!all[ev.id]) {
      const cat = readJSON(CAT_KEY, {})[ev.id];
      const guests = ev.guests?.length || ev.capacity || 50;
      const seats = cat?.seats || 8;
      const n = Math.ceil(guests / seats);
      all[ev.id] = {
        shape: "Redonda", cloth: "Blanco", fold: "Sobre",
        seats, spare: 1,
        tables: Array.from({ length: n }, (_, i) => ({ id: uid(), name: `Mesa ${i + 1}`, seats })),
        assign: {},
      };
      save();
    }
    return all[ev.id];
  }

  const guestsOf = (ev) => (Array.isArray(ev.guests) ? ev.guests : []);

  /* ---------- Acciones ---------- */

  function setSeats(cfg, value) {
    cfg.seats = Math.max(2, Math.min(20, Math.round(value) || 8));
    cfg.tables.forEach((t) => { t.seats = cfg.seats; });
    save(); renderAll();
  }

  function setTableCount(cfg, ev, value) {
    const n = Math.max(1, Math.min(300, Math.round(value) || 1));
    if (n < cfg.tables.length) {
      // Quitar mesas del final y liberar a sus invitados
      const removed = new Set(cfg.tables.slice(n).map((t) => t.id));
      for (const g of Object.keys(cfg.assign)) if (removed.has(cfg.assign[g])) delete cfg.assign[g];
      cfg.tables = cfg.tables.slice(0, n);
    } else {
      for (let i = cfg.tables.length; i < n; i++) cfg.tables.push({ id: uid(), name: `Mesa ${i + 1}`, seats: cfg.seats });
    }
    save(); renderAll();
  }

  // Reparte en orden: primero hasta sillas - reserva; después usa la reserva
  function autoAssign(cfg, ev) {
    const names = guestsOf(ev);
    cfg.assign = {};
    const counts = Object.fromEntries(cfg.tables.map((t) => [t.id, 0]));
    const limits = [cfg.seats - cfg.spare, cfg.seats];
    for (const limit of limits) {
      for (const name of names) {
        if (cfg.assign[name]) continue;
        const table = cfg.tables.find((t) => counts[t.id] < Math.max(0, limit));
        if (!table) continue;
        cfg.assign[name] = table.id;
        counts[table.id]++;
      }
    }
    save(); renderAll();
    const left = names.filter((n) => !cfg.assign[n]).length;
    window.toast?.(left ? `Faltan ${left} lugares: agrega mesas o reduce la reserva.` : "Invitados asignados. Revisa las mesas.", left ? "error" : "success");
  }

  function assignGuest(cfg, name, tableId) {
    if (tableId) cfg.assign[name] = tableId; else delete cfg.assign[name];
    save(); renderAll();
  }

  /* ---------- Cálculos ---------- */

  function analyze(cfg, ev) {
    const names = guestsOf(ev);
    const counts = Object.fromEntries(cfg.tables.map((t) => [t.id, 0]));
    for (const n of names) if (cfg.assign[n] && counts[cfg.assign[n]] !== undefined) counts[cfg.assign[n]]++;
    const assigned = names.filter((n) => cfg.assign[n] && counts[cfg.assign[n]] !== undefined).length;
    const capacity = cfg.tables.reduce((s, t) => s + t.seats, 0);
    const recommended = cfg.tables.reduce((s, t) => s + Math.max(0, t.seats - cfg.spare), 0);
    const full = cfg.tables.filter((t) => counts[t.id] >= t.seats - cfg.spare && counts[t.id] > 0);
    const over = cfg.tables.filter((t) => counts[t.id] > t.seats);
    return { names, counts, assigned, unassigned: names.length - assigned, capacity, recommended, full, over };
  }

  /* ---------- Render ---------- */

  function renderSelect() {
    const sorted = [...events].sort((a, b) => eventDate(a) - eventDate(b));
    $("#event-select").replaceChildren(...sorted.map((e) =>
      el("option", { value: e.id, textContent: `${e.title} · ${fmtDay(eventDate(e))}` })));
    if (!sorted.find((e) => e.id === currentId)) currentId = sorted[0]?.id || null;
    $("#event-select").value = currentId || "";
    return sorted.find((e) => e.id === currentId) || null;
  }

  function fillSelect(id, options, value) {
    $(id).replaceChildren(...options.map((o) => el("option", { value: o, textContent: o })));
    $(id).value = value;
  }

  function renderSettings(cfg) {
    fillSelect("#shape", SHAPES, cfg.shape);
    fillSelect("#cloth", CLOTHS, cfg.cloth);
    fillSelect("#fold", FOLDS, cfg.fold);
    $("#seats").value = cfg.seats;
    $("#spare").value = cfg.spare;
    $("#tables-count").value = cfg.tables.length;
  }

  function renderSummary(a, cfg) {
    const stat = (v, l) => el("div", { className: "stat" }, [el("strong", { textContent: String(v) }), el("span", { textContent: l })]);
    $("#summary").replaceChildren(
      stat(a.names.length, "Invitados"),
      stat(cfg.tables.length, "Mesas"),
      stat(a.capacity, "Lugares totales"),
      stat(a.assigned, "Asignados"),
      stat(a.unassigned, "Sin mesa"),
    );
  }

  function renderWarnings(a, cfg, ev) {
    const items = [];
    if (!a.names.length) items.push("El evento no tiene lista de invitados. Agrégala en la pantalla principal para asignar mesas.");
    if (a.capacity < a.names.length) items.push(`Hay ${a.names.length} invitados y solo ${a.capacity} lugares. Agrega mesas.`);
    if (a.unassigned > 0 && a.names.length) items.push(`${a.unassigned} invitado(s) sin mesa.`);
    if (a.over.length) items.push(`Mesa(s) con más personas que sillas: ${a.over.map((t) => t.name).join(", ")}.`);
    if (a.full.length) {
      const list = a.full.length <= 4 ? a.full.map((t) => t.name).join(", ") : `${a.full.length} de ${cfg.tables.length} mesas`;
      items.push(`Mesa(s) en su límite recomendado (sin reserva libre): ${list}.`);
    }
    if (a.names.length && cfg.seats - cfg.spare > 0 && a.names.length > a.recommended) {
      const needed = Math.ceil(a.names.length / (cfg.seats - cfg.spare));
      items.push(`Para dejar ${cfg.spare} silla(s) libre(s) por mesa se necesitan ${needed} mesas (hay ${cfg.tables.length}).`);
    }
    const box = $("#warnings");
    if (!items.length) {
      box.replaceChildren(el("div", { className: "ok" }, [el("strong", { textContent: "Distribución completa y dentro de la capacidad." })]));
    } else {
      box.replaceChildren(el("div", { className: "warn" }, [
        el("strong", { textContent: "Revisar la distribución" }),
        el("ul", {}, items.map((t) => el("li", { textContent: t }))),
      ]));
    }
  }

  function renderTables(a, cfg, ev) {
    const names = guestsOf(ev);
    $("#tables").replaceChildren(...cfg.tables.map((t) => {
      const count = a.counts[t.id] || 0;
      const pct = t.seats ? Math.min(100, Math.round((count / t.seats) * 100)) : 0;
      const state = count > t.seats ? "over" : count >= t.seats - cfg.spare && count > 0 ? "full" : "";
      const nameInput = el("input", { type: "text", value: t.name, maxLength: 40, "aria-label": "Nombre de la mesa" });
      on(nameInput, "change", () => { t.name = nameInput.value.trim() || t.name; save(); renderAll(); });
      const guestsHere = names.filter((n) => cfg.assign[n] === t.id);
      return el("div", { className: "tbl " + state }, [
        nameInput,
        el("div", { className: "muted", textContent: `${count} de ${t.seats} lugares · reserva ${cfg.spare}` }),
        el("div", { className: "bar " + state }, [el("div", { style: `width:${pct}%` })]),
        el("div", { className: "muted", style: "margin-top:6px", textContent: `Montaje: ${cfg.shape.toLowerCase()} · mantel ${cfg.cloth.toLowerCase()} · doblado ${cfg.fold.toLowerCase()}` }),
        guestsHere.length ? el("ul", {}, guestsHere.map((g) => el("li", { textContent: g }))) : el("div", { className: "muted", style: "margin-top:6px", textContent: "Sin invitados asignados." }),
      ]);
    }));
  }

  function renderGuests(a, cfg, ev) {
    const q = ($("#search").value || "").trim().toLowerCase();
    const names = guestsOf(ev).filter((n) => !q || n.toLowerCase().includes(q));
    if (!names.length) {
      $("#guests").replaceChildren(el("p", { className: "muted", textContent: q ? "Ningún invitado coincide con la búsqueda." : "Sin invitados todavía." }));
      return;
    }
    $("#guests").replaceChildren(...names.map((n) => {
      const sel = el("select", {}, [
        el("option", { value: "", textContent: "Sin mesa" }),
        ...cfg.tables.map((t) => el("option", { value: t.id, textContent: `${t.name} (${a.counts[t.id] || 0}/${t.seats})` })),
      ]);
      sel.value = cfg.assign[n] || "";
      on(sel, "change", () => assignGuest(cfg, n, sel.value));
      return el("div", { className: "guest" }, [el("span", { textContent: n }), sel]);
    }));
  }

  function renderAll() {
    events = readJSON(MAIN_KEY, []);
    const ev = renderSelect();
    $("#empty").classList.toggle("hidden", !!ev);
    $("#content").classList.toggle("hidden", !ev);
    if (!ev) return;
    const cfg = cfgFor(ev);
    renderSettings(cfg);
    const a = analyze(cfg, ev);
    renderSummary(a, cfg);
    renderWarnings(a, cfg, ev);
    renderTables(a, cfg, ev);
    renderGuests(a, cfg, ev);
  }

  /* ---------- Eventos ---------- */

  const current = () => {
    const ev = events.find((x) => x.id === currentId);
    return ev ? { ev, cfg: cfgFor(ev) } : null;
  };

  on($("#event-select"), "change", (e) => { currentId = e.target.value; renderAll(); });
  on($("#shape"), "change", (e) => { const c = current(); if (c) { c.cfg.shape = e.target.value; save(); renderAll(); } });
  on($("#cloth"), "change", (e) => { const c = current(); if (c) { c.cfg.cloth = e.target.value; save(); renderAll(); } });
  on($("#fold"), "change", (e) => { const c = current(); if (c) { c.cfg.fold = e.target.value; save(); renderAll(); } });
  on($("#seats"), "change", (e) => { const c = current(); if (c) setSeats(c.cfg, Number(e.target.value)); });
  on($("#spare"), "change", (e) => {
    const c = current(); if (!c) return;
    c.cfg.spare = Math.max(0, Math.min(5, Math.round(Number(e.target.value)) || 0));
    save(); renderAll();
  });
  on($("#tables-count"), "change", (e) => { const c = current(); if (c) setTableCount(c.cfg, c.ev, Number(e.target.value)); });
  on($("#search"), "input", () => { const c = current(); if (c) renderGuests(analyze(c.cfg, c.ev), c.cfg, c.ev); });
  on($("#auto"), "click", () => { const c = current(); if (c) autoAssign(c.cfg, c.ev); });
  on($("#clear"), "click", async () => {
    const c = current(); if (!c) return;
    const ok = await window.confirmAsk("¿Quitar todas las asignaciones de invitados a mesas?", { okText: "Quitar", danger: true });
    if (!ok) return;
    c.cfg.assign = {}; save(); renderAll();
  });

  on($("#export"), "click", () => {
    const c = current(); if (!c) return;
    const a = analyze(c.cfg, c.ev);
    const lines = [
      `PLANO DE MESAS: ${c.ev.title}`,
      `${fmtDay(eventDate(c.ev))} · ${a.names.length} invitados · ${c.cfg.tables.length} mesas`,
      `Montaje general: mesa ${c.cfg.shape.toLowerCase()}, mantel ${c.cfg.cloth.toLowerCase()}, doblado de servilletas: ${c.cfg.fold.toLowerCase()}`,
      "",
    ];
    for (const t of c.cfg.tables) {
      const guests = a.names.filter((n) => c.cfg.assign[n] === t.id);
      lines.push(`${t.name} (${guests.length}/${t.seats})`);
      lines.push(...(guests.length ? guests.map((g) => `   - ${g}`) : ["   (sin invitados)"]));
      lines.push("");
    }
    if (a.unassigned) lines.push(`SIN MESA: ${a.names.filter((n) => !c.cfg.assign[n]).join(", ")}`);
    const blob = new Blob([lines.join("\n") + "\n"], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = el("a", { href: url, download: `plano-mesas-${c.ev.title.replace(/[^\w]+/g, "-").toLowerCase()}.txt` });
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  renderAll();
})();
