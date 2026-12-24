/* Cronograma previo, programa del día, vista en vivo y recomendación de fotos según inversión */
(() => {
  "use strict";

  const MAIN_KEY = "organizador-eventos:v1";      // eventos (lo escribe index.html)
  const PLAN_KEY = "organizador-eventos:plan:v1"; // cronogramas y análisis (lo escribe esta página)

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

  function readJSON(key, fallback) {
    try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; } catch { return fallback; }
  }
  function writeJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); }
    catch { window.toast?.("No se pudo guardar. Revisa el espacio del navegador.", "error"); }
  }

  const toMin = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
  const hhmm = (min) => {
    const m = ((min % 1440) + 1440) % 1440;
    return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
  };
  const eventDate = (ev) => new Date(`${ev.date}T00:00`);
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const fmtDay = (d) => d.toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  const daysUntil = (ev) => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    return Math.round((eventDate(ev) - today) / 86400000);
  };

  /* ---------- Plantillas ---------- */

  // [días antes del evento, tarea]
  const BEFORE_TEMPLATE = [
    [180, "Definir presupuesto, número de invitados y tipo de evento"],
    [150, "Reservar el lugar"],
    [120, "Contratar catering, fotógrafo y música"],
    [90, "Enviar invitaciones o save the date"],
    [60, "Definir menú, decoración y zona de fotos"],
    [30, "Cerrar confirmaciones (RSVP) y confirmar proveedores"],
    [14, "Lista final de invitados y plano de mesas"],
    [7, "Confirmar horarios y montaje con proveedores; playlist lista"],
    [3, "Preparar kit de emergencia y lista de fotos clave"],
    [1, "Ensayo de sonido y luces; pagar saldos pendientes"],
  ];

  // Programa de servicio de 5 horas (300 min). Minutos respecto al inicio del servicio.
  // [minuto, actividad, fase, duración en minutos, nota]
  const SERVICE_TEMPLATE = [
    [-60, "Llegada del equipo y montaje", "previo", 60, "Revisar sonido, luces y mesas antes de abrir"],
    [0, "Recepción y bebida de bienvenida", "servicio", 20, "Música ambiental; invitados ubicados en mesas"],
    [20, "Palabras de bienvenida", "servicio", 10, "Micrófono listo; avisar al anfitrión 5 min antes"],
    [30, "Fotos de grupo en la zona de foto", "servicio", 20, "Usar el plano de mesas; luz según la recomendación"],
    [50, "Ceremonia o actividad de inicio", "servicio", 20, "Solo si aplica al tipo de evento"],
    [70, "Cena o comida servida", "servicio", 60, "Coordinar con cocina: primer plato al minuto 70"],
    [130, "Brindis", "servicio", 15, "Preparar copas y un mensaje breve"],
    [145, "Postre o pastel", "servicio", 20, "Bajar luces para el momento del pastel"],
    [165, "Actividad principal (juegos, discurso o show)", "servicio", 45, "Tener plan B si se retrasa"],
    [210, "Música y baile", "servicio", 60, "Playlist por bloques; pausa para agua"],
    [270, "Fotos finales y recuerdos", "servicio", 15, "Cámara en la zona de foto"],
    [285, "Cierre y despedida", "servicio", 15, "Avisos de salida y entrega de detalles"],
    [300, "Desmontaje y limpieza", "posterior", 45, "Fuera del servicio: equipo y proveedores"],
  ];

  // Crea la lista del día a partir de la hora de inicio del servicio
  function buildDay(base) {
    return SERVICE_TEMPLATE.map(([off, title, phase, dur, tip]) => ({
      id: uid(), time: hhmm(base + off), title, phase, dur, tip, owner: "", done: false,
    }));
  }

  /* ---------- Estado ---------- */

  let plan = readJSON(PLAN_KEY, {});
  let events = [];
  let currentId = null;

  function save() { writeJSON(PLAN_KEY, plan); }

  // Crea el cronograma automáticamente la primera vez que se abre el evento
  function ensurePlan(ev) {
    if (!plan[ev.id]) {
      const base = ev.time ? toMin(ev.time) : 18 * 60;
      plan[ev.id] = {
        before: BEFORE_TEMPLATE.map(([days, title]) => ({ id: uid(), days, title, owner: "", done: false })),
        day: buildDay(base),
        serviceMin: 300,
        photo: { analysis: null, budget: 2, effort: 2, days: 14 },
      };
      save();
    }
    return plan[ev.id];
  }

  /* ---------- Selector de evento y encabezado ---------- */

  function renderSelect() {
    const sorted = [...events].sort((a, b) => eventDate(a) - eventDate(b));
    const select = $("#event-select");
    select.replaceChildren(...sorted.map((e) => el("option", { value: e.id, textContent: `${e.title} · ${fmtDay(eventDate(e))}` })));
    if (!sorted.find((e) => e.id === currentId)) currentId = sorted[0]?.id || null;
    select.value = currentId || "";
    return sorted.find((e) => e.id === currentId) || null;
  }

  function renderAll() {
    events = readJSON(MAIN_KEY, []);
    const ev = renderSelect();
    $("#empty").classList.toggle("hidden", !!ev);
    $("#content").classList.toggle("hidden", !ev);
    if (!ev) { $("#event-info").textContent = ""; $("#countdown").textContent = ""; return; }

    const p = ensurePlan(ev);
    $("#event-info").textContent = `${fmtDay(eventDate(ev))}${ev.time ? " · " + ev.time : ""}${ev.location ? " · " + ev.location : ""}`;
    const d = daysUntil(ev);
    $("#countdown").textContent =
      d > 0 ? `Faltan ${d} día${d === 1 ? "" : "s"} para el evento.`
      : d === 0 ? "¡El evento es hoy!"
      : `El evento fue hace ${-d} día${d === -1 ? "" : "s"}.`;

    renderBefore(ev, p);
    renderDay(ev, p);
    renderLive(ev, p);
    renderPhoto(ev, p);
  }

  /* ---------- 1. Antes del evento ---------- */

  function renderBefore(ev, p) {
    const d = eventDate(ev);
    const items = [...p.before].sort((a, b) => b.days - a.days);
    const done = items.filter((i) => i.done).length;
    $("#before-progress").style.width = (items.length ? Math.round((done / items.length) * 100) : 0) + "%";

    $("#before-list").replaceChildren(...items.map((item) => {
      const cb = el("input", { type: "checkbox", checked: item.done });
      on(cb, "change", () => { item.done = cb.checked; save(); renderAll(); });

      const owner = el("input", { type: "text", value: item.owner, placeholder: "Responsable", maxLength: 40 });
      on(owner, "change", () => { item.owner = owner.value.trim(); save(); });

      const del = el("button", { className: "btn small danger", type: "button", textContent: "✕", title: "Quitar tarea" });
      on(del, "click", () => { p.before = p.before.filter((x) => x !== item); save(); renderAll(); });

      const due = addDays(d, -item.days);
      const isPast = due < new Date(new Date().setHours(0, 0, 0, 0)) && !item.done;
      return el("li", { className: "row-item" + (item.done ? " done" : "") + (isPast ? " past" : "") }, [
        cb,
        el("div", { className: "grow" }, [
          el("div", { className: "t", textContent: item.title }),
          el("div", { className: "muted", textContent: `${item.days} día${item.days === 1 ? "" : "s"} antes · ${fmtDay(due)}${isPast ? " · vencida" : ""}` }),
        ]),
        owner,
        del,
      ]);
    }));
  }

  on(document.getElementById("before-add"), "submit", (e) => {
    e.preventDefault();
    const ev = events.find((x) => x.id === currentId);
    const p = plan[currentId];
    const title = $("#before-title").value.trim();
    const days = Math.max(0, parseInt($("#before-days").value, 10) || 0);
    if (!ev || !p || !title) return;
    p.before.push({ id: uid(), days, title, owner: "", done: false });
    save();
    $("#before-title").value = "";
    renderAll();
  });

  /* ---------- 2. Programa del día ---------- */

  const isService = (i) => (i.phase || "servicio") === "servicio";

  // Ventana del servicio: empieza con la primera actividad de servicio y dura serviceMin
  function serviceWindow(p) {
    const svc = p.day.filter(isService);
    const len = p.serviceMin || 300;
    const start = svc.length ? Math.min(...svc.map((i) => toMin(i.time))) : 18 * 60;
    return { start, end: start + len, len };
  }

  function renderDay(ev, p) {
    const items = [...p.day].sort((a, b) => toMin(a.time) - toMin(b.time));
    $("#service-hours").value = String(serviceWindow(p).len / 60);
    renderTimeline(p);
    renderChecks(p);
    $("#day-list").replaceChildren(...items.map((item) => {
      const time = el("input", { type: "time", value: item.time });
      on(time, "change", () => { if (time.value) { item.time = time.value; save(); renderAll(); } });

      const title = el("input", { type: "text", value: item.title, maxLength: 120 });
      on(title, "change", () => { item.title = title.value.trim() || item.title; save(); renderAll(); });

      const owner = el("input", { type: "text", value: item.owner, placeholder: "Responsable", maxLength: 40 });
      on(owner, "change", () => { item.owner = owner.value.trim(); save(); });

      const dur = el("input", { type: "number", value: item.dur, min: 5, max: 600, title: "Minutos" });
      on(dur, "change", () => { item.dur = Math.max(5, parseInt(dur.value, 10) || 30); save(); renderAll(); });

      const del = el("button", { className: "btn small danger", type: "button", textContent: "✕", title: "Quitar" });
      on(del, "click", () => { p.day = p.day.filter((x) => x !== item); save(); renderAll(); });

      const phaseLabel = { previo: "Antes del servicio", posterior: "Después del servicio" }[item.phase] || "Servicio";
      const meta = el("div", { className: "muted", textContent: [phaseLabel, item.tip].filter(Boolean).join(" · ") });
      return el("li", { className: "row-item" + (item.phase && item.phase !== "servicio" ? " outside" : "") }, [
        time, el("div", { className: "grow" }, [title, meta]), owner, dur, el("span", { className: "muted", textContent: "min" }), del,
      ]);
    }));
  }

  function renderTimeline(p) {
    const w = serviceWindow(p);
    const svc = p.day.filter(isService);
    const palette = ["b0", "b1", "b2", "b3"];
    const blocks = svc.map((i, idx) => {
      const left = ((toMin(i.time) - w.start) / w.len) * 100;
      const width = (i.dur / w.len) * 100;
      return el("div", {
        className: "block " + palette[idx % palette.length],
        title: `${i.time} · ${i.title} (${i.dur} min)`,
        style: `left:${Math.max(0, left)}%;width:${Math.max(0, width)}%`,
        textContent: width >= 9 ? i.title : "",
      });
    });
    const hours = w.len / 60;
    const ticks = [];
    for (let h = 0; h <= hours; h++) {
      ticks.push(el("span", { className: "tick", style: `left:${((h * 60) / w.len) * 100}%`, textContent: hhmm(w.start + h * 60) }));
    }
    $("#timeline").replaceChildren(el("div", { className: "track" }, blocks), el("div", { className: "ticks" }, ticks));
  }

  function renderChecks(p) {
    const w = serviceWindow(p);
    const svc = p.day.filter(isService).sort((a, b) => toMin(a.time) - toMin(b.time));
    const msgs = [];
    let prevEnd = null;
    for (const i of svc) {
      const s = toMin(i.time), e = s + i.dur;
      if (s < w.start || e > w.end) msgs.push(`«${i.title}» queda fuera de las ${w.len / 60} horas del servicio.`);
      if (prevEnd !== null && s < prevEnd) msgs.push(`«${i.title}» empieza antes de que termine la actividad anterior.`);
      prevEnd = Math.max(prevEnd ?? 0, e);
    }
    const used = svc.reduce((s, i) => s + i.dur, 0);
    const free = w.len - used;
    const summary = `Servicio ${hhmm(w.start)} a ${hhmm(w.end)} (${w.len / 60} h). Actividades: ${used} min. ` +
      (free > 0 ? `${free} min sin asignar.` : free < 0 ? `Hay ${-free} min de más.` : "Todo el tiempo está asignado.");
    $("#day-checks").replaceChildren(
      el("li", { className: "muted", textContent: summary }),
      ...msgs.map((m) => el("li", { className: "warn", textContent: "⚠️ " + m }))
    );
  }

  on(document.getElementById("day-add"), "submit", (e) => {
    e.preventDefault();
    const p = plan[currentId];
    if (!p) return;
    const time = $("#day-time").value;
    const title = $("#day-title").value.trim();
    if (!time || !title) return;
    p.day.push({ id: uid(), time, title, phase: "servicio", dur: Math.max(5, parseInt($("#day-dur").value, 10) || 30), owner: "", done: false });
    save();
    $("#day-title").value = "";
    renderAll();
  });

  on(document.getElementById("day-restore"), "click", async () => {
    const ev = events.find((x) => x.id === currentId);
    const p = plan[currentId];
    if (!ev || !p) return;
    const ok = await window.confirmAsk("¿Regenerar el programa de servicio? Se pierden tus cambios de horarios y responsables.", { okText: "Regenerar", danger: true });
    if (!ok) return;
    const base = ev.time ? toMin(ev.time) : 18 * 60;
    p.day = buildDay(base);
    save();
    renderAll();
  });

  on(document.getElementById("service-hours"), "change", (e) => {
    const p = plan[currentId];
    if (!p) return;
    const h = Math.min(12, Math.max(1, Number(e.target.value) || 5));
    p.serviceMin = Math.round(h * 60);
    save();
    renderAll();
  });

  on(document.getElementById("day-export"), "click", () => {
    const ev = events.find((x) => x.id === currentId);
    const p = plan[currentId];
    if (!ev || !p) return;
    const w = serviceWindow(p);
    const items = [...p.day].sort((a, b) => toMin(a.time) - toMin(b.time));
    const lines = [
      `PROGRAMA: ${ev.title}`,
      `${fmtDay(eventDate(ev))} · servicio de ${hhmm(w.start)} a ${hhmm(w.end)} (${w.len / 60} h)`,
      "",
    ];
    for (const i of items) {
      const tag = isService(i) ? "" : " (fuera del servicio)";
      lines.push(`${i.time}–${hhmm(toMin(i.time) + i.dur)}  ${i.title}${tag}${i.owner ? " [" + i.owner + "]" : ""}`);
      if (i.tip) lines.push(`        Nota: ${i.tip}`);
    }
    const blob = new Blob([lines.join("\n") + "\n"], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = el("a", { href: url, download: `programa-${ev.title.replace(/[^\w]+/g, "-").toLowerCase()}.txt` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  /* ---------- 3. En vivo ---------- */

  function renderLive(ev, p) {
    const items = [...p.day].sort((a, b) => toMin(a.time) - toMin(b.time));
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    $("#clock").textContent = now.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

    const isToday = daysUntil(ev) === 0;
    let current = null, next = null;
    if (isToday) {
      current = items.find((i) => toMin(i.time) <= nowMin && nowMin < toMin(i.time) + i.dur) || null;
      next = items.find((i) => toMin(i.time) > nowMin) || null;
    }

    if (!isToday) {
      $("#live-now").textContent = daysUntil(ev) > 0 ? "Aún no es el día" : "El evento ya pasó";
      $("#live-now-meta").textContent = daysUntil(ev) > 0 ? `Faltan ${daysUntil(ev)} días` : "";
      $("#live-next").textContent = items[0] ? items[0].title : "—";
      $("#live-next-meta").textContent = items[0] ? `Empieza a las ${items[0].time}` : "";
    } else {
      $("#live-now").textContent = current ? current.title : "Sin actividad en este momento";
      $("#live-now-meta").textContent = current
        ? `Termina en ${toMin(current.time) + current.dur - nowMin} min${current.owner ? " · " + current.owner : ""}`
        : "";
      $("#live-next").textContent = next ? next.title : "No hay más actividades hoy";
      $("#live-next-meta").textContent = next ? `Empieza en ${toMin(next.time) - nowMin} min (${next.time})` : "";
    }

    $("#live-list").replaceChildren(...items.map((i) => {
      const status = !isToday ? "" : i === current ? "current" : toMin(i.time) + i.dur <= nowMin ? "past" : "";
      return el("li", { className: "row-item " + status }, [
        el("strong", { textContent: i.time, style: "min-width:52px" }),
        el("div", { className: "grow" }, [
          el("div", { textContent: i.title }),
          el("div", { className: "muted", textContent: `${i.dur} min${i.owner ? " · " + i.owner : ""}` }),
        ]),
      ]);
    }));
  }

  /* ---------- 4. Fotos e inversión ---------- */

  const LIGHT_LABEL = { top: "arriba", right: "derecha", bottom: "abajo", left: "izquierda" };
  const OPPOSITE = { top: "bottom", bottom: "top", left: "right", right: "left" };

  function loadImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("No se pudo leer " + file.name)); };
      img.src = url;
    });
  }

  // Mide brillo por lado, contraste, desorden visual y zonas oscuras
  async function analyzeFile(file) {
    const img = await loadImage(file);
    const W = 120, H = Math.max(1, Math.round((img.height / img.width) * W));
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, W, H);
    const d = ctx.getImageData(0, 0, W, H).data;

    const g = new Float32Array(W * H);
    for (let i = 0, p = 0; i < g.length; i++, p += 4) g[i] = 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2];

    const strips = { top: [], bottom: [], left: [], right: [] };
    let sum = 0, sum2 = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const v = g[y * W + x];
      sum += v; sum2 += v * v;
      if (y < H * 0.2) strips.top.push(v);
      if (y > H * 0.8) strips.bottom.push(v);
      if (x < W * 0.2) strips.left.push(v);
      if (x > W * 0.8) strips.right.push(v);
    }
    const n = W * H;
    const mean = sum / n;
    const std = Math.sqrt(Math.max(0, sum2 / n - mean * mean));
    const avg = (a) => a.reduce((s, v) => s + v, 0) / a.length;
    const sideMean = Object.fromEntries(Object.entries(strips).map(([k, a]) => [k, avg(a)]));

    // Luz: el lado que más supera al opuesto (ventanas o lámparas)
    let lightSide = null, bestDiff = 0;
    for (const side of Object.keys(OPPOSITE)) {
      const diff = sideMean[side] - sideMean[OPPOSITE[side]];
      if (diff > bestDiff) { bestDiff = diff; lightSide = side; }
    }
    if (bestDiff < 15) lightSide = null;

    // Desorden visual: gradiente medio
    let grad = 0, gCount = 0;
    for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
      const v = g[y * W + x];
      grad += Math.abs(g[y * W + x + 1] - v) + Math.abs(g[(y + 1) * W + x] - v);
      gCount += 2;
    }
    const clutter = grad / gCount;

    // Zonas oscuras en una cuadrícula de 3x3
    let darkCells = 0;
    for (let cy = 0; cy < 3; cy++) for (let cx = 0; cx < 3; cx++) {
      let cs = 0, cn = 0;
      for (let y = Math.floor((cy * H) / 3); y < Math.floor(((cy + 1) * H) / 3); y++)
        for (let x = Math.floor((cx * W) / 3); x < Math.floor(((cx + 1) * W) / 3); x++) { cs += g[y * W + x]; cn++; }
      if (cn && cs / cn < mean * 0.55) darkCells++;
    }

    return { lightSide, bestDiff, mean, std, clutter, darkCells };
  }

  function aggregate(list) {
    const votes = {};
    list.forEach((a) => { if (a.lightSide) votes[a.lightSide] = (votes[a.lightSide] || 0) + 1; });
    const top = Object.entries(votes).sort((a, b) => b[1] - a[1])[0];
    const avg = (k) => list.reduce((s, a) => s + a[k], 0) / list.length;
    return {
      lightSide: top && top[1] >= Math.ceil(list.length / 2) ? top[0] : null,
      mean: avg("mean"), std: avg("std"), clutter: avg("clutter"), darkCells: Math.round(avg("darkCells")),
      count: list.length,
    };
  }

  // Nivel de inversión: 1 = sin gasto, 2 = económico, 3 = completo
  function tierFor(p, a) {
    let t = Math.round((p.budget + p.effort) / 2);
    if (p.days <= 3) t = Math.min(t, 2);                       // poco tiempo: nada de montajes grandes
    if (a && (a.mean < 90 || a.std > 55)) t = Math.max(t, 2);   // oscuro o de luz muy dura: hace falta luz extra
    return t;
  }

  function photoActions(a) {
    const extra = [];
    if (!a) return extra;
    if (a.lightSide) extra.push(`Pon el fondo en la pared ${LIGHT_LABEL[OPPOSITE[a.lightSide]]} y la cámara junto a la luz (${LIGHT_LABEL[a.lightSide]}).`);
    else extra.push("No se detecta una fuente de luz clara: ilumina al grupo desde los lados, no desde atrás.");
    if (a.mean < 90) extra.push("El salón se ve oscuro: sube la luz general antes de tomar fotos.");
    if (a.std > 55) extra.push("La luz es muy dura (mucho contraste): busca sombra o usa cortinas para suavizarla.");
    if (a.clutter > 18) extra.push("El fondo tiene mucho detalle: usa una pared lisa o un telón neutro.");
    if (a.darkCells >= 3) extra.push("Hay varias zonas oscuras: no ubiques a nadie ni la zona de foto en esos rincones.");
    return extra;
  }

  const TIER_INFO = {
    1: {
      name: "Sin gasto",
      cost: "Sin inversión adicional",
      result: "Foto correcta con el lugar tal como está.",
      base: [
        "Mueve mesas para dejar libre el pasillo entre la pared de fondo y la cámara.",
        "Fotografía con luz natural en horas suaves (después del amanecer o antes del atardecer).",
        "Usa el celular en modo retrato, a la altura del pecho del grupo.",
        "Enciende las lámparas del salón y apaga las luces de techo que dejan sombras duras.",
      ],
    },
    2: {
      name: "Económico",
      cost: "Inversión baja: pocas compras pequeñas",
      result: "Foto cuidada, con luz controlada y fondo limpio.",
      base: [
        "Telón o tela lisa de color neutro como fondo.",
        "Dos luces LED portátiles a unos 45° (una principal y una de relleno).",
        "Trípode o soporte para el celular, y batería externa.",
        "Haz una prueba de luz 30 minutos antes de la llegada de los invitados.",
      ],
    },
    3: {
      name: "Completo",
      cost: "Inversión alta: proveedores y montaje",
      result: "Foto de nivel profesional, con control total de luz y fondo.",
      base: [
        "Fotógrafo profesional con la lista de fotos clave.",
        "Iluminación de evento o de estudio con difusores.",
        "Fondo a medida (estructura, flores o letras) en la pared elegida.",
        "Ensayo de posiciones y luz con el equipo el día anterior.",
        "Equipo de respaldo (cámara, batería y luces extra).",
      ],
    },
  };

  function renderPhoto(ev, p) {
    const ph = p.photo;
    $("#budget").value = String(ph.budget);
    $("#effort").value = String(ph.effort);
    $("#days").value = String(ph.days);

    const a = ph.analysis;
    $("#analysis").replaceChildren(...(a ? [
      el("p", { className: "muted", textContent: `Resultado de ${a.count} foto${a.count === 1 ? "" : "s"}:` }),
      el("ul", {}, [
        el("li", { textContent: a.lightSide ? `Luz principal desde la pared de ${LIGHT_LABEL[a.lightSide]}.` : "No hay una fuente de luz clara." }),
        el("li", { textContent: `Brillo ${a.mean < 90 ? "bajo" : a.mean > 190 ? "alto" : "medio"} · contraste ${a.std > 55 ? "alto (luz dura)" : a.std < 25 ? "bajo (luz plana)" : "medio"}.` }),
        el("li", { textContent: `Fondo ${a.clutter > 18 ? "con mucho detalle" : "relativamente limpio"}${a.darkCells ? ` · ${a.darkCells} zona(s) oscura(s)` : ""}.` }),
      ]),
    ] : [el("p", { className: "muted", textContent: "Todavía no hay fotos analizadas. Sube una o dos para ver la recomendación." })]));

    const t = tierFor(ph, a);
    const base = Math.round((ph.budget + ph.effort) / 2);
    const extra = photoActions(a);
    const note = t > base
      ? `Subimos la recomendación a "${TIER_INFO[t].name}" porque la foto muestra ${a && a.mean < 90 ? "un salón oscuro" : "luz muy dura"}, y eso requiere luz extra aunque el presupuesto sea menor.`
      : ph.days <= 3 && (ph.budget + ph.effort) / 2 > 2
        ? "Con pocos días para preparar no recomendamos montajes grandes; por eso la opción sugerida es la económica."
        : "";
    $("#tier-note").textContent = note;

    $("#tiers").replaceChildren(...[1, 2, 3].map((n) => {
      const info = TIER_INFO[n];
      const actions = [...info.base, ...(n >= 2 ? extra : extra.slice(0, 2))];
      return el("div", { className: "tier" + (n === t ? " recommended" : "") }, [
        n === t ? el("span", { className: "badge", textContent: "Recomendada para tu situación" }) : null,
        el("h3", { textContent: `${n}. ${info.name}` }),
        el("div", { className: "muted", textContent: info.cost }),
        el("div", { style: "margin-top:6px", textContent: info.result }),
        el("ul", {}, actions.map((x) => el("li", { textContent: x }))),
      ]);
    }));
  }

  on(document.getElementById("photos"), "change", async (e) => {
    const files = [...e.target.files].slice(0, 3);
    const p = plan[currentId];
    if (!files.length || !p) return;
    $("#analysis").replaceChildren(el("p", { className: "muted", textContent: "Analizando fotos…" }));
    $("#thumbs").replaceChildren(...files.map((f) => el("img", { src: URL.createObjectURL(f), alt: f.name })));
    try {
      const results = [];
      for (const f of files) results.push(await analyzeFile(f));
      p.photo.analysis = aggregate(results);
      save();
    } catch (err) {
      window.toast?.(err.message, "error");
    }
    renderAll();
  });

  ["budget", "effort", "days"].forEach((id) => {
    on(document.getElementById(id), "change", () => {
      const p = plan[currentId];
      if (!p) return;
      const v = parseInt($(`#${id}`).value, 10);
      p.photo[id] = Number.isFinite(v) ? Math.max(0, v) : p.photo[id];
      save();
      renderAll();
    });
  });

  /* ---------- Pestañas y arranque ---------- */

  document.querySelectorAll(".tab").forEach((btn) => {
    on(btn, "click", () => {
      document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b === btn));
      document.querySelectorAll(".panel").forEach((panel) =>
        panel.classList.toggle("active", panel.id === "tab-" + btn.dataset.tab));
    });
  });

  on(document.getElementById("event-select"), "change", (e) => { currentId = e.target.value; renderAll(); });

  renderAll();
  setInterval(() => {
    const ev = events.find((x) => x.id === currentId);
    if (ev && plan[currentId]) renderLive(ev, plan[currentId]);
  }, 15000);
})();
