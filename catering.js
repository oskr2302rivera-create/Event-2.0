/* Catering: vajilla, cristalería, bebidas, tragos y presupuesto calculados desde invitados y mesas */
(() => {
  "use strict";

  const MAIN_KEY = "organizador-eventos:v1";
  const CAT_KEY = "organizador-eventos:catering:v1";

  /* ---------- Utilidades ---------- */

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
  const fmtNum = (n) => Number(n).toLocaleString("es-ES", { maximumFractionDigits: 1 });

  /* ---------- Reglas de vajilla y cristalería ----------
     per: "guest" (por invitado), "table" (por mesa), "fixed" (cantidad fija, sin margen)
     when: condición de opción (null = siempre) */
  const WARE = [
    { key: "plato_base", name: "Plato base", per: "guest", when: null, rule: "1 por invitado" },
    { key: "plato_entrada", name: "Platos de entrada", per: "table", seats: true, when: null, rule: "Mesas × sillas por mesa" },
    { key: "cuchillo", name: "Cuchillos", per: "guest", when: null, rule: "1 por invitado" },
    { key: "tenedor", name: "Tenedores", per: "guest", when: null, rule: "1 por invitado" },
    { key: "copa_agua", name: "Copas de agua", per: "guest", when: null, rule: "1 por invitado" },
    { key: "copa_vino", name: "Copas de vino", per: "guest", when: "vino", rule: "1 por invitado (si hay vino)" },
    { key: "vaso_licor", name: "Vasos de licor y tragos", per: "guest", factor: 3, when: "licor", rule: "3 por invitado (triplicar, si hay licor)" },
    { key: "taza", name: "Tazas de café y té", per: "guest", when: "cafe_te", rule: "1 por invitado (si hay café o té)" },
    { key: "plato_postre", name: "Platos de postre", per: "guest", when: "postre", rule: "1 por invitado (si hay postre)" },
    { key: "tenedor_postre", name: "Tenedores de postre", per: "guest", when: "postre", rule: "1 por invitado (si hay postre)" },
    { key: "panera", name: "Paneras", per: "table", factor: 1, when: null, rule: "1 por mesa" },
    { key: "paila_postre", name: "Paila de postres (bandeja)", per: "fixed", when: "postre", fixedBy: 25, rule: "1 cada 25 invitados" },
    { key: "paila_cafe", name: "Paila de café (cafetera)", per: "fixed", when: "cafe", fixedBy: 25, rule: "1 cada 25 invitados" },
  ];

  /* ---------- Tragos (receta por trago, por servicio) ----------
     ml por servicio. bottle = tamaño de botella para calcular cuántas comprar. */
  const DRINKS = {
    mojito: {
      name: "Mojito",
      ingredients: [
        { name: "Ron blanco", ml: 45, bottle: 750, unit: "ml" },
        { name: "Jugo de limón", ml: 30, bottle: null, unit: "ml" },
        { name: "Jarabe de azúcar", ml: 15, bottle: 500, unit: "ml" },
        { name: "Soda", ml: 60, bottle: 1000, unit: "ml" },
        { name: "Hierbabuena", ml: 1, bottle: null, unit: "ramitas" },
      ],
    },
    gin: {
      name: "Gin tonic",
      ingredients: [
        { name: "Ginebra", ml: 50, bottle: 750, unit: "ml" },
        { name: "Agua tónica", ml: 150, bottle: 1000, unit: "ml" },
        { name: "Rodajas de limón", ml: 1, bottle: null, unit: "rodajas" },
      ],
    },
    cuba: {
      name: "Cuba libre",
      ingredients: [
        { name: "Ron", ml: 50, bottle: 750, unit: "ml" },
        { name: "Cola", ml: 150, bottle: 1000, unit: "ml" },
        { name: "Limón (1/8 por trago)", ml: 0.125, bottle: null, unit: "limones" },
      ],
    },
  };

  /* ---------- Estado ---------- */

  let all = readJSON(CAT_KEY, {});
  let events = [];
  let currentId = null;

  const defaultCfg = () => ({
    guests: null, seats: 8, margin: 10, wineCopas: 2, drinksPer: 2,
    vino: false, licor: false, postre: false, cafe: false, te: false,
    picks: { mojito: true, gin: true, cuba: true },
    lock: null,
  });

  function cfgFor(ev) {
    if (!all[ev.id]) { all[ev.id] = defaultCfg(); save(); }
    return all[ev.id];
  }
  const save = () => writeJSON(CAT_KEY, all);

  /* ---------- Cálculo ---------- */

  function compute(cfg, ev) {
    // Mismo valor que muestra el campo "Invitados" (si no hay uno guardado)
    const guests = Math.max(1, Math.round(cfg.guests ?? (ev.guests?.length || ev.capacity || 50)));
    const seats = Math.max(2, Math.round(cfg.seats || 8));
    const tables = Math.ceil(guests / seats);
    const mult = 1 + (Number(cfg.margin) || 0) / 100;
    // Redondeo hacia arriba tolerante a errores de punto flotante (60 × 1.1 = 66, no 67)
    const up = (n) => Math.ceil(Math.round(n * mult * 1000) / 1000);
    const on_ = {
      vino: !!cfg.vino, licor: !!cfg.licor, postre: !!cfg.postre, cafe: !!cfg.cafe, te: !!cfg.te,
      cafe_te: !!(cfg.cafe || cfg.te),
    };

    // Vajilla
    const ware = [];
    for (const r of WARE) {
      if (r.when && !on_[r.when]) continue;
      let base, prepare;
      if (r.per === "guest") {
        base = guests * (r.factor || 1);
        prepare = up(base);
      } else if (r.per === "table") {
        base = tables * (r.seats ? seats : (r.factor || 1));
        prepare = up(base);
      } else {
        base = Math.ceil(guests / r.fixedBy);
        prepare = base; // equipos: sin margen
      }
      ware.push({ name: r.name, base, prepare, rule: r.rule, fixed: r.per === "fixed" });
    }

    // Bebidas
    const drinks = [];
    drinks.push({ name: "Agua (botellas de 1.5 L)", base: Math.ceil((guests * 0.5) / 1.5), prepare: Math.ceil((guests * 0.5 * mult) / 1.5), rule: "0.5 L por invitado" });
    if (cfg.vino) drinks.push({ name: "Vino (botellas de 750 ml)", base: Math.ceil((guests * (cfg.wineCopas || 0)) / 5), prepare: Math.ceil((guests * (cfg.wineCopas || 0) * mult) / 5), rule: `${cfg.wineCopas || 0} copas por invitado; 5 copas por botella` });
    if (cfg.cafe) drinks.push({ name: "Café (tazas)", base: guests, prepare: up(guests), rule: "1 taza por invitado" });
    if (cfg.te) drinks.push({ name: "Té (bolsitas)", base: Math.ceil(guests * 0.5), prepare: Math.ceil(guests * 0.5 * mult), rule: "0.5 bolsita por invitado" });

    // Tragos
    let cocktails = null;
    if (cfg.licor) {
      const chosen = Object.keys(DRINKS).filter((k) => cfg.picks?.[k]);
      const totalServings = guests * (cfg.drinksPer || 0);
      const perDrink = chosen.length ? totalServings / chosen.length : 0;
      cocktails = chosen.map((k) => {
        const d = DRINKS[k];
        const ings = d.ingredients.map((ing) => {
          const base = perDrink * ing.ml;
          const prepareMl = base * mult;
          let buy;
          if (ing.unit === "ml") buy = ing.bottle ? `${Math.ceil(prepareMl / ing.bottle)} botella(s) de ${ing.bottle} ml` : `${fmtNum(Math.ceil(prepareMl))} ml`;
          else buy = `${Math.ceil(perDrink * ing.ml * mult)} ${ing.unit}`;
          return { name: ing.name, base: ing.unit === "ml" ? `${fmtNum(Math.ceil(base))} ml` : `${fmtNum(Math.ceil(base))} ${ing.unit}`, buy };
        });
        return { key: k, name: d.name, servings: Math.ceil(perDrink), ings };
      });
    }

    return { guests, tables, seats, mult, ware, drinks, cocktails, cfg };
  }

  /* Totales para comparar contra la reunión final */
  function totalsOf(res) {
    const t = {};
    res.ware.forEach((w) => { t[`ware:${w.name}`] = w.prepare; });
    res.drinks.forEach((d) => { t[`drink:${d.name}`] = d.prepare; });
    t.guests = res.guests;
    t.tables = res.tables;
    return t;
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

  function fillForm(cfg, ev) {
    $("#guests").value = cfg.guests ?? (ev.guests?.length || ev.capacity || 50);
    $("#seats").value = cfg.seats;
    $("#margin").value = cfg.margin;
    $("#wine-per").value = cfg.wineCopas;
    $("#drinks-per").value = cfg.drinksPer;
    document.querySelectorAll("[data-opt]").forEach((cb) => { cb.checked = !!cfg[cb.dataset.opt]; });
  }

  function table(id, rows) {
    $(id).replaceChildren(...rows.map((r) => el("tr", {}, [
      el("td", {}, [r.name, r.sub ? el("div", { className: "sub", textContent: r.sub }) : null]),
      el("td", { className: "num", textContent: fmtNum(r.base) }),
      el("td", { className: "num tot", textContent: fmtNum(r.prepare) }),
      el("td", { className: "sub", textContent: r.rule }),
    ])));
  }

  function renderLockState(res, cfg) {
    const box = $("#lock-banner");
    const diffBox = $("#changes");
    if (!cfg.lock) {
      box.classList.remove("ok");
      box.replaceChildren(el("strong", { textContent: "Pendiente: falta confirmar en la reunión final." }),
        el("div", { className: "muted", textContent: "Revisa las cantidades y confírmalas antes del evento." }));
      diffBox.replaceChildren();
      return;
    }
    const when = new Date(cfg.lock.at).toLocaleString("es-ES", { dateStyle: "medium", timeStyle: "short" });
    const now = totalsOf(res);
    const was = cfg.lock.totals;
    const diffs = Object.keys({ ...now, ...was }).filter((k) => now[k] !== was[k]).map((k) => {
      const label = { guests: "Invitados", tables: "Mesas" }[k] || k.replace(/^(ware|drink):/, "");
      if (was[k] === undefined) return `Nuevo: ${label} (${now[k]})`;
      if (now[k] === undefined) return `Quitado: ${label}`;
      return `${label}: ${was[k]} → ${now[k]}`;
    });
    box.classList.toggle("ok", diffs.length === 0);
    box.replaceChildren(
      el("strong", { textContent: diffs.length ? "Confirmado el " + when + ", pero cambió algo desde entonces." : "Confirmado en la reunión final el " + when + "." }),
    );
    diffBox.replaceChildren(...(diffs.length ? [el("strong", { textContent: "Cambios desde la reunión final:" }), el("ul", {}, diffs.map((d) => el("li", { textContent: d })))] : []));
  }

  function statBox(value, label) {
    return el("div", { className: "stat" }, [el("strong", { textContent: String(value) }), el("span", { textContent: label })]);
  }

  /* ---------- Presupuesto ----------
     Precios de referencia (€). Fuentes de rango: catering corporativo en Portugal 20–120 €/persona
     y menú servido de hotel ~51 €/persona; mobiliario 1,50–6 € por silla y 7–12 € por mesa. Reemplazar con cotizaciones. */
  const BUDGET_DEFAULTS = {
    "menu": 35,
    "bev:Agua (botellas de 1.5 L)": 1.2,
    "bev:Vino (botellas de 750 ml)": 6,
    "bev:Café (tazas)": 0.8,
    "bev:Té (bolsitas)": 0.3,
    "ing:Ron blanco": 12, "ing:Ron": 12, "ing:Ginebra": 14,
    "ing:Agua tónica": 1.5, "ing:Cola": 1.5, "ing:Soda": 1.2, "ing:Jarabe de azúcar": 3,
    "juice:Jugo de limón": 2,
    "unit:Hierbabuena": 0.2, "unit:Rodajas de limón": 0.2, "unit:Limón (1/8 por trago)": 0.3,
    "rent:Sillas": 0, "rent:Mesas": 0,
    "staff:Meseros": 12, "staff:Bar": 14,
  };
  const eur = (n) => (Number(n) || 0).toLocaleString("es-ES", { style: "currency", currency: "EUR" });
  let lastBudget = null;

  // Líneas del presupuesto a partir de la calculadora, el personal de montaje y las mesas
  function budgetLines(cfg, ev, res) {
    const rows = [];
    const g = res.guests, mult = res.mult;
    const add = (id, name, qty, unit, group) => rows.push({ id, name, qty, unit, group, def: BUDGET_DEFAULTS[id] ?? 0 });

    add("menu", "Menú servido (entrada, plato principal y postre)", g, "invitado", "Comida");
    res.ware.forEach((w) => add("ware:" + w.name, w.name, w.prepare, "pieza", "Vajilla y cristalería"));
    res.drinks.forEach((d) => add("bev:" + d.name, d.name, d.prepare, d.name.includes("Agua") ? "botella" : "unidad", "Bebidas"));

    if (cfg.licor) {
      const chosen = Object.keys(DRINKS).filter((k) => cfg.picks?.[k]);
      const per = chosen.length ? (g * (cfg.drinksPer || 0)) / chosen.length : 0;
      for (const k of chosen) {
        for (const ing of DRINKS[k].ingredients) {
          const ml = per * ing.ml * mult;
          const label = `${ing.name} (${DRINKS[k].name})`;
          if (ing.unit === "ml" && ing.bottle) rows.push({ id: "ing:" + ing.name, name: label, qty: Math.ceil(ml / ing.bottle), unit: `botella ${ing.bottle} ml`, group: "Tragos", def: BUDGET_DEFAULTS["ing:" + ing.name] ?? 0 });
          else if (ing.unit === "ml") rows.push({ id: "juice:" + ing.name, name: label, qty: +(ml / 1000).toFixed(2), unit: "litro", group: "Tragos", def: BUDGET_DEFAULTS["juice:" + ing.name] ?? 2 });
          else rows.push({ id: "unit:" + ing.name, name: label, qty: Math.ceil(per * ing.ml * mult), unit: ing.unit, group: "Tragos", def: BUDGET_DEFAULTS["unit:" + ing.name] ?? 0.2 });
        }
      }
    }

    // Personal: meseros y bar, según la lista de personal del montaje
    const staff = readJSON("organizador-eventos:montaje:v1", {}).staff?.[ev.id] || [];
    const hours = cfg.budget?.hours ?? 6;
    const meseros = staff.filter((s) => s.role === "Mesero").length;
    const bar = staff.filter((s) => s.role === "Bar").length;
    rows.push({ id: "staff:Meseros", name: `Meseros (${meseros} personas)`, qty: meseros * hours, unit: "hora", group: "Personal", def: BUDGET_DEFAULTS["staff:Meseros"] });
    if (bar) rows.push({ id: "staff:Bar", name: `Bar (${bar} persona)`, qty: bar * hours, unit: "hora", group: "Personal", def: BUDGET_DEFAULTS["staff:Bar"] });

    // Alquiler de mobiliario (0 si es propio)
    rows.push({ id: "rent:Sillas", name: "Alquiler de sillas", qty: res.guests, unit: "silla", group: "Mobiliario", def: 0 });
    rows.push({ id: "rent:Mesas", name: "Alquiler de mesas", qty: res.tables, unit: "mesa", group: "Mobiliario", def: 0 });
    return rows;
  }

  function renderBudget(cfg, ev, res) {
    cfg.prices ||= {};
    cfg.budget ||= { margin: 10, iva: 23, hours: 6 };
    const b = cfg.budget;
    $("#b-margin").value = b.margin;
    $("#b-iva").value = b.iva;
    $("#b-hours").value = b.hours;

    const rows = budgetLines(cfg, ev, res);
    let subtotal = 0;
    let lastGroup = null;
    const trs = [];
    for (const r of rows) {
      const price = cfg.prices[r.id] ?? r.def;
      const sub = r.qty * price;
      subtotal += sub;
      if (r.group !== lastGroup) {
        trs.push(el("tr", {}, [el("td", { colSpan: 5, className: "sub", style: "padding-top:12px", textContent: r.group.toUpperCase() })]));
        lastGroup = r.group;
      }
      const input = el("input", { type: "number", min: 0, step: 0.01, value: price, style: "width:110px;text-align:right", "aria-label": `Precio de ${r.name}` });
      on(input, "change", () => { cfg.prices[r.id] = Math.max(0, Number(input.value) || 0); save(); renderAll(); });
      trs.push(el("tr", {}, [
        el("td", { textContent: r.name }),
        el("td", { className: "num", textContent: Number.isInteger(r.qty) ? String(r.qty) : r.qty.toFixed(2) }),
        el("td", { className: "sub", textContent: r.unit }),
        el("td", { className: "num" }, [input]),
        el("td", { className: "num tot", textContent: eur(sub) }),
      ]));
    }
    $("#budget-rows").replaceChildren(...trs);

    const margin = subtotal * ((Number(b.margin) || 0) / 100);
    const base = subtotal + margin;
    const iva = base * ((Number(b.iva) || 0) / 100);
    const total = base + iva;
    const guests = res.guests;
    lastBudget = { subtotal, margin, iva, total, perGuest: total / guests };

    $("#budget-totals").replaceChildren(
      statBox(eur(subtotal), "Subtotal"),
      statBox(eur(margin), `Margen o imprevistos (${b.margin}%)`),
      statBox(eur(iva), `IVA (${b.iva}%)`),
      statBox(eur(total), "Total del presupuesto"),
      statBox(eur(total / guests), "Por invitado"),
    );

    const budget = Number(ev.budget);
    const box = $("#budget-compare");
    if (!budget) {
      box.replaceChildren(el("p", { className: "muted", textContent: "Define un presupuesto en el evento para compararlo con este cálculo." }));
    } else {
      const diff = budget - total;
      box.replaceChildren(el("div", { className: diff >= 0 ? "ok-box" : "warn-box" }, [
        el("strong", { textContent: diff >= 0
          ? `Dentro del presupuesto: quedan ${eur(diff)} de ${eur(budget)}.`
          : `Excede el presupuesto por ${eur(-diff)} (presupuesto ${eur(budget)}).` }),
      ]));
    }
  }

  function renderAll() {
    events = readJSON(MAIN_KEY, []);
    const ev = renderSelect();
    $("#empty").classList.toggle("hidden", !!ev);
    $("#content").classList.toggle("hidden", !ev);
    if (!ev) return;
    const cfg = cfgFor(ev);
    fillForm(cfg, ev);
    $("#cocktails-card").classList.toggle("hidden", !cfg.licor);

    const res = compute(cfg, ev);
    $("#summary").replaceChildren(
      statBox(res.guests, "Invitados"),
      statBox(res.tables, "Mesas"),
      statBox(res.seats, "Sillas por mesa"),
      statBox(`${cfg.margin}%`, "Margen al preparar"),
    );
    table("#ware", res.ware.map((w) => ({ name: w.name, base: w.base, prepare: w.prepare, rule: w.fixed ? w.rule + " · sin margen" : w.rule })));
    table("#drinks-table", res.drinks.map((d) => ({ name: d.name, base: d.base, prepare: d.prepare, rule: d.rule })));

    // Tragos
    $("#drink-picks").replaceChildren(...Object.entries(DRINKS).map(([k, d]) => {
      const cb = el("input", { type: "checkbox", checked: !!cfg.picks[k] });
      on(cb, "change", () => { cfg.picks[k] = cb.checked; save(); renderAll(); });
      return el("label", {}, [cb, d.name]);
    }));
    $("#recipes").replaceChildren(...(res.cocktails || []).map((c) =>
      el("div", { className: "drink" }, [
        el("h3", { textContent: `${c.name} · ${fmtNum(c.servings)} tragos` }),
        el("div", { className: "scroll" }, [
          el("table", {}, [
            el("thead", {}, [el("tr", {}, [el("th", { textContent: "Ingrediente" }), el("th", { className: "num", textContent: "Por preparar (sin margen)" }), el("th", { className: "num", textContent: "Comprar (con margen)" })])]),
            el("tbody", {}, c.ings.map((i) => el("tr", {}, [
              el("td", { textContent: i.name }), el("td", { className: "num", textContent: i.base }), el("td", { className: "num tot", textContent: i.buy }),
            ]))),
          ]),
        ]),
      ])));

    renderLockState(res, cfg);
    renderBudget(cfg, ev, res);
    save();
  }

  /* ---------- Eventos ---------- */

  function currentCfg() { const ev = events.find((x) => x.id === currentId); return ev ? { ev, cfg: cfgFor(ev) } : null; }

  ["guests", "seats", "margin", "wine-per", "drinks-per"].forEach((id) => {
    on($("#" + id), "change", () => {
      const c = currentCfg(); if (!c) return;
      const map = { guests: "guests", seats: "seats", margin: "margin", "wine-per": "wineCopas", "drinks-per": "drinksPer" };
      const v = Number($("#" + id).value);
      if (Number.isFinite(v)) c.cfg[map[id]] = v;
      save(); renderAll();
    });
  });

  document.querySelectorAll("[data-opt]").forEach((cb) => {
    on(cb, "change", () => {
      const c = currentCfg(); if (!c) return;
      c.cfg[cb.dataset.opt] = cb.checked;
      save(); renderAll();
    });
  });

  on($("#event-select"), "change", (e) => { currentId = e.target.value; renderAll(); });

  on($("#lock"), "click", () => {
    const c = currentCfg(); if (!c) return;
    const res = compute(c.cfg, c.ev);
    c.cfg.lock = { at: new Date().toISOString(), totals: totalsOf(res) };
    save(); renderAll();
  });

  on($("#export"), "click", () => {
    const c = currentCfg(); if (!c) return;
    const res = compute(c.cfg, c.ev);
    const lines = [
      `CATERING: ${c.ev.title}`,
      `${fmtDay(eventDate(c.ev))} · ${res.guests} invitados · ${res.tables} mesas de ${res.seats} sillas · margen ${c.cfg.margin}%`,
      "",
      "VAJILLA Y CRISTALERÍA (base → a preparar)",
      ...res.ware.map((w) => `  ${w.name}: ${w.base} → ${w.prepare}${w.fixed ? " (sin margen)" : ""}`),
      "",
      "BEBIDAS (base → a preparar)",
      ...res.drinks.map((d) => `  ${d.name}: ${d.base} → ${d.prepare}`),
    ];
    if (lastBudget) {
      lines.push("", `PRESUPUESTO: total ${eur(lastBudget.total)} (${eur(lastBudget.perGuest)} por invitado; incluye margen ${eur(lastBudget.margin)} e IVA ${eur(lastBudget.iva)})`);
    }
    if (res.cocktails) {
      lines.push("", "TRAGOS");
      for (const t of res.cocktails) {
        lines.push(`  ${t.name} (${fmtNum(t.servings)} tragos)`);
        for (const i of t.ings) lines.push(`    - ${i.name}: comprar ${i.buy}`);
      }
    }
    const blob = new Blob([lines.join("\n") + "\n"], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = el("a", { href: url, download: `catering-${c.ev.title.replace(/[^\w]+/g, "-").toLowerCase()}.txt` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  // Ajustes del presupuesto: margen, IVA y horas del personal
  for (const [id, key] of [["b-margin", "margin"], ["b-iva", "iva"], ["b-hours", "hours"]]) {
    on($("#" + id), "change", () => {
      const c = currentCfg(); if (!c) return;
      c.cfg.budget ||= { margin: 10, iva: 23, hours: 6 };
      const v = Number($("#" + id).value);
      if (Number.isFinite(v) && v >= 0) c.cfg.budget[key] = v;
      save(); renderAll();
    });
  }

  renderAll();
})();
