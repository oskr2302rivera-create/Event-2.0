/* Lista de montaje: por evento, con una lista fija que se copia a cada evento y un registro de olvidos */
(() => {
  "use strict";

  const MAIN_KEY = "organizador-eventos:v1";
  const KEY = "organizador-eventos:montaje:v1";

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
  const daysUntil = (ev) => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    return Math.round((eventDate(ev) - today) / 86400000);
  };

  /* ---------- Zonas y lista inicial ---------- */

  const ZONES = {
    llevar: { name: "Llevar al evento", when: "Empaca 1 día antes" },
    montaje: { name: "Montaje del salón", when: "Listo antes de que lleguen los invitados" },
    antes: { name: "Últimos 30 minutos", when: "Antes de abrir la puerta" },
    cierre: { name: "Al terminar", when: "Antes de salir del lugar" },
  };

  const TEMPLATE = [
    ["llevar", "Cables de audio, extensiones y cinta adhesiva"],
    ["llevar", "Cargadores y batería externa (celular, micrófono, cámara)"],
    ["llevar", "Música en USB o playlist descargada sin internet"],
    ["llevar", "Lista de invitados impresa y plano de mesas"],
    ["llevar", "Tarjetas de nombre para las mesas"],
    ["llevar", "Tarjetas de memoria y batería de la cámara"],
    ["llevar", "Teléfonos de proveedores y de emergencia"],
    ["llevar", "Efectivo para imprevistos y propinas"],
    ["llevar", "Kit: tijeras, pegamento, alfileres, toallitas y botiquín"],
    ["llevar", "Señalética (flechas, letreros de baño y entrada)"],
    ["llevar", "Confirmación o contrato de cada proveedor"],
    ["montaje", "Mesas y sillas contadas según la lista final"],
    ["montaje", "Manteles, servilletas y vajilla completos"],
    ["montaje", "Sonido probado con micrófono"],
    ["montaje", "Luces de la zona de foto probadas"],
    ["montaje", "Fondo de la zona de foto colocado"],
    ["montaje", "Pasillo de la zona de foto despejado (sin mesas)"],
    ["montaje", "Hielo, agua y bebidas en su lugar"],
    ["montaje", "Baños con papel, jabón y toallas"],
    ["montaje", "Extintor visible y salidas despejadas"],
    ["montaje", "Mesa de registro o regalos lista"],
    ["montaje", "Basureros en puntos visibles"],
    ["antes", "Confirmar llegada de proveedores (catering, DJ, fotógrafo)"],
    ["antes", "Música y temperatura del salón ajustadas"],
    ["antes", "Cada mesa tiene su tarjeta"],
    ["antes", "Micrófono, celular y cámara con batería"],
    ["antes", "Luces de la entrada encendidas"],
    ["antes", "Repasar el programa del día con el equipo"],
    ["cierre", "Recoger objetos personales de mesas y baños"],
    ["cierre", "Revisar cajones, cocina y zona de foto"],
    ["cierre", "Pagar a proveedores o dejar saldos anotados"],
    ["cierre", "Respaldar las fotos de la cámara"],
    ["cierre", "Apagar equipos, luces y aire"],
    ["cierre", "Cerrar con llaves y verificar la puerta"],
  ];

  /* ---------- Estado ---------- */

  let data = readJSON(KEY, null);
  if (!data) data = { events: {}, forgotten: [] };
  // Lista fija inicial: solo si falta (conserva personal y datos existentes)
  if (!Array.isArray(data.master)) {
    data.master = TEMPLATE.map(([zone, text]) => ({ id: uid(), zone, text, source: "plantilla" }));
    writeJSON(KEY, data);
  }
  data.staff ||= {};   // personal por evento: { [eventId]: [{id,name,role,arrival,confirmed}] }
  data.owners ||= {};  // responsable por zona: { [eventId]: { [zoneId]: staffId } }
  let events = [];
  let currentId = null;

  const save = () => writeJSON(KEY, data);

  const staffOf = () => (data.staff[currentId] ||= []);
  const ownersOf = () => (data.owners[currentId] ||= {});

  function ownerSelect(zoneId) {
    const sel = el("select", { style: "max-width:200px" }, [
      el("option", { value: "", textContent: "Sin responsable" }),
      ...staffOf().map((s) => el("option", { value: s.id, textContent: s.name })),
    ]);
    sel.value = ownersOf()[zoneId] || "";
    on(sel, "change", () => {
      if (sel.value) ownersOf()[zoneId] = sel.value; else delete ownersOf()[zoneId];
      save(); renderAll();
    });
    return el("label", { className: "muted", style: "font-size:.85rem" }, ["Responsable: ", sel]);
  }

  function renderStaff() {
    const list = staffOf();
    const box = $("#staff-list");
    if (!list.length) {
      box.replaceChildren(el("p", { className: "muted", textContent: "Aún no hay personal registrado para este evento." }));
      return;
    }
    box.replaceChildren(...list.map((s) => {
      const cb = el("input", { type: "checkbox", checked: !!s.confirmed });
      on(cb, "change", () => { s.confirmed = cb.checked; save(); renderAll(); });
      const del = el("button", { className: "btn small danger", type: "button", textContent: "✕", title: "Quitar" });
      on(del, "click", () => {
        data.staff[currentId] = staffOf().filter((x) => x !== s);
        for (const z of Object.keys(ownersOf())) if (ownersOf()[z] === s.id) delete ownersOf()[z];
        save(); renderAll();
      });
      return el("div", { className: "item" + (s.confirmed ? " done" : "") }, [
        cb,
        el("span", { className: "grow" }, [
          el("strong", { textContent: s.name }),
          el("div", { className: "muted", textContent: `${s.role}${s.arrival ? " · llega a las " + s.arrival : ""}` }),
        ]),
        s.confirmed ? el("span", { className: "tag", textContent: "confirmado" }) : null,
        del,
      ]);
    }));
  }

  on(document.getElementById("staff-add"), "submit", (e) => {
    e.preventDefault();
    const name = $("#staff-name").value.trim();
    if (!name || !currentId) return;
    staffOf().push({ id: uid(), name, role: $("#staff-role").value, arrival: $("#staff-arrival").value, confirmed: false });
    save();
    $("#staff-name").value = "";
    $("#staff-arrival").value = "";
    renderAll();
  });

  // Copia de la lista fija al evento la primera vez que se abre
  function ensureChecklist(ev) {
    if (!data.events[ev.id]) {
      data.events[ev.id] = data.master.map((m) => ({ id: uid(), zone: m.zone, text: m.text, done: false, source: m.source }));
      save();
    }
    return data.events[ev.id];
  }

  /* ---------- Render ---------- */

  function renderSelect() {
    const sorted = [...events].sort((a, b) => eventDate(a) - eventDate(b));
    $("#event-select").replaceChildren(...sorted.map((e) =>
      el("option", { value: e.id, textContent: `${e.title} · ${fmtDay(eventDate(e))}` })));
    if (!sorted.find((e) => e.id === currentId)) {
      // Por defecto, el próximo evento
      const upcoming = sorted.find((e) => daysUntil(e) >= 0) || sorted[sorted.length - 1];
      currentId = upcoming?.id || null;
    }
    $("#event-select").value = currentId || "";
    return sorted.find((e) => e.id === currentId) || null;
  }

  function renderBanner(ev, items) {
    const pending = items.filter((i) => !i.done).length;
    const d = daysUntil(ev);
    const box = $("#banner");
    box.classList.toggle("ok", pending === 0);
    const when = d > 0 ? `en ${d} día${d === 1 ? "" : "s"}` : d === 0 ? "hoy" : "ya pasó";
    box.replaceChildren(
      el("strong", { textContent: pending === 0 ? "Todo listo para " + ev.title : `Faltan ${pending} punto${pending === 1 ? "" : "s"} del montaje de ${ev.title}` }),
      el("div", { className: "muted", textContent: `Evento ${when} · ${items.length - pending} de ${items.length} listos` }),
    );
    document.title = pending && d >= 0 && d <= 7 ? `(${pending}) Lista de montaje` : "Lista de montaje";
  }

  function renderZones(items) {
    const zones = $("#zones");
    zones.replaceChildren(el("h2", { textContent: "Lista del evento" }));
    for (const [zoneId, meta] of Object.entries(ZONES)) {
      const list = items.filter((i) => i.zone === zoneId);
      const done = list.filter((i) => i.done).length;
      const pct = list.length ? Math.round((done / list.length) * 100) : 100;

      const addInput = el("input", { type: "text", placeholder: "Agregar punto a esta zona", maxLength: 160 });
      const fixedCb = el("input", { type: "checkbox", checked: true });
      const addBtn = el("button", { className: "btn small", type: "button", textContent: "Agregar" });
      on(addBtn, "click", () => {
        const text = addInput.value.trim();
        if (!text) return;
        const eventItems = data.events[currentId];
        eventItems.push({ id: uid(), zone: zoneId, text, done: false, source: "tú" });
        if (fixedCb.checked && !data.master.some((m) => m.text === text && m.zone === zoneId)) {
          data.master.push({ id: uid(), zone: zoneId, text, source: "tú" });
        }
        save(); renderAll();
      });

      zones.append(el("div", { className: "zone" }, [
        el("div", { className: "zone-head" }, [
          el("strong", { textContent: `${meta.name} (${done}/${list.length})` }),
          el("span", { className: "muted", textContent: meta.when }),
          ownerSelect(zoneId),
        ]),
        el("div", { className: "progress" }, [el("div", { style: `width:${pct}%` })]),
        ...list.map((item) => {
          const cb = el("input", { type: "checkbox", checked: item.done });
          on(cb, "change", () => { item.done = cb.checked; save(); renderAll(); });
          const del = el("button", { className: "btn small danger", type: "button", textContent: "✕", title: "Quitar de este evento" });
          on(del, "click", () => { data.events[currentId] = data.events[currentId].filter((x) => x !== item); save(); renderAll(); });
          const tag = item.source === "olvido" ? el("span", { className: "tag olvido", textContent: "olvidado antes" }) : null;
          return el("div", { className: "item" + (item.done ? " done" : "") }, [cb, el("span", { className: "grow", textContent: item.text }), tag, del]);
        }),
        el("div", { className: "add" }, [addInput, el("label", { className: "check" }, [fixedCb, "también en la lista fija"]), addBtn]),
      ]));
    }
  }

  function renderMaster() {
    const box = $("#master");
    box.replaceChildren(...Object.keys(ZONES).map((zoneId) => {
      const list = data.master.filter((m) => m.zone === zoneId);
      return el("div", { className: "zone" }, [
        el("strong", { textContent: ZONES[zoneId].name }),
        ...list.map((m) => {
          const del = el("button", { className: "btn small danger", type: "button", textContent: "✕" });
          on(del, "click", () => { data.master = data.master.filter((x) => x !== m); save(); renderAll(); });
          return el("div", { className: "item" }, [
            el("span", { className: "grow", textContent: m.text }),
            m.source && m.source !== "plantilla" ? el("span", { className: "tag olvido", textContent: m.source }) : null,
            del,
          ]);
        }),
      ]);
    }));
    $("#forget-zone").replaceChildren(...Object.entries(ZONES).map(([k, z]) => el("option", { value: k, textContent: z.name })));
    $("#master-zone").replaceChildren(...Object.entries(ZONES).map(([k, z]) => el("option", { value: k, textContent: z.name })));
  }

  function renderAll() {
    events = readJSON(MAIN_KEY, []);
    const ev = renderSelect();
    $("#empty").classList.toggle("hidden", !!ev);
    $("#content").classList.toggle("hidden", !ev);
    if (!ev) { $("#banner").replaceChildren(); document.title = "Lista de montaje"; return; }
    const items = ensureChecklist(ev);
    renderBanner(ev, items);
    renderStaff();
    renderZones(items);
    renderMaster();
  }

  /* ---------- Eventos ---------- */

  on($("#event-select"), "change", (e) => { currentId = e.target.value; renderAll(); });

  on($("#forget-form"), "submit", (e) => {
    e.preventDefault();
    const text = $("#forget-text").value.trim();
    const zone = $("#forget-zone").value;
    if (!text || !currentId) return;
    const ev = events.find((x) => x.id === currentId);
    const label = ev ? `olvidado en ${ev.title}` : "olvidado";
    data.events[currentId].push({ id: uid(), zone, text, done: false, source: "olvido" });
    if (!data.master.some((m) => m.text === text && m.zone === zone)) {
      data.master.push({ id: uid(), zone, text, source: label });
    }
    data.forgotten.push({ text, zone, eventId: currentId, at: new Date().toISOString() });
    save();
    $("#forget-text").value = "";
    renderAll();
  });

  on($("#master-add"), "submit", (e) => {
    e.preventDefault();
    const text = $("#master-text").value.trim();
    if (!text) return;
    data.master.push({ id: uid(), zone: $("#master-zone").value, text, source: "tú" });
    save();
    $("#master-text").value = "";
    renderAll();
  });

  // Trae los puntos fijos nuevos a este evento (sin duplicar textos)
  on($("#sync"), "click", () => {
    const items = data.events[currentId];
    if (!items) return;
    let added = 0;
    for (const m of data.master) {
      if (!items.some((i) => i.text === m.text && i.zone === m.zone)) {
        items.push({ id: uid(), zone: m.zone, text: m.text, done: false, source: m.source });
        added++;
      }
    }
    save();
    window.toast?.(added ? `Se agregaron ${added} punto(s) de la lista fija.` : "Este evento ya tiene todos los puntos de la lista fija.", added ? "success" : "info");
    renderAll();
  });

  renderAll();
  setInterval(renderAll, 60000);
})();
