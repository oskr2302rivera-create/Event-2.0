/* Planificador de fotos: calcula el mejor fondo, la cámara y la distribución de mesas */
(() => {
  "use strict";

  const STORAGE_KEY = "organizador-eventos:fotos:v1";
  const OPP = { top: "bottom", bottom: "top", left: "right", right: "left" };
  const LABEL = { top: "arriba", right: "derecha", bottom: "abajo", left: "izquierda" };
  const $ = (s) => document.querySelector(s);

  /* ---------- Geometría ---------- */

  // Convierte (posición a lo largo de la pared, profundidad desde la pared) a coordenadas del plano
  function toXY(side, along, depth, W, L) {
    switch (side) {
      case "top": return { x: along, y: depth };
      case "bottom": return { x: along, y: L - depth };
      case "left": return { x: depth, y: along };
      case "right": return { x: W - depth, y: along };
    }
  }

  // Rectángulo en coordenadas del plano a partir de un rango en la pared
  function rectOnWall(side, a1, a2, d1, d2, W, L) {
    const pts = [
      toXY(side, a1, d1, W, L), toXY(side, a2, d1, W, L),
      toXY(side, a1, d2, W, L), toXY(side, a2, d2, W, L),
    ];
    return {
      x1: Math.min(...pts.map((p) => p.x)), x2: Math.max(...pts.map((p) => p.x)),
      y1: Math.min(...pts.map((p) => p.y)), y2: Math.max(...pts.map((p) => p.y)),
    };
  }

  const alongDim = (side, W, L) => (side === "top" || side === "bottom" ? W : L);
  const depthDim = (side, W, L) => (side === "top" || side === "bottom" ? L : W);

  // ¿Un círculo (mesa con sillas) choca con un rectángulo?
  function circleHitsRect(cx, cy, r, rect) {
    const nx = Math.max(rect.x1, Math.min(cx, rect.x2));
    const ny = Math.max(rect.y1, Math.min(cy, rect.y2));
    return (cx - nx) ** 2 + (cy - ny) ** 2 < r * r;
  }

  /* ---------- Cálculo ---------- */

  // Puntúa cada pared como posible fondo
  function scoreWall(side, inp) {
    const { W, L, windows, entrance } = inp;
    let s = Math.min(alongDim(side, W, L), 8) / 8; // más pared = más opciones
    if (windows !== "none") {
      if (side === windows) s -= 3;          // fondo con la luz detrás del grupo (contraluz)
      else if (side === OPP[windows]) s += 3; // luz de frente al grupo
      else s += 0.5;                          // luz de costado: aceptable
    }
    if (side === entrance) s -= 2;           // evitar que la gente pase frente al fondo
    return s;
  }

  function compute(inp) {
    const { W, L, windows, entrance, tables, diameter, people } = inp;
    const warnings = [];

    // 1) Pared de fondo
    const walls = ["top", "right", "bottom", "left"];
    const backdrop = walls.reduce((best, w) =>
      scoreWall(w, inp) > scoreWall(best, inp) ? w : best, walls[0]);
    const camSide = OPP[backdrop]; // la cámara queda frente al fondo

    const along = alongDim(backdrop, W, L);
    const depth = depthDim(backdrop, W, L);

    // 2) Zona de foto
    const groupWidth = Math.min(Math.max(people * 0.45, 2.5), along - 1.5);
    const center = along / 2;
    const near = Math.min(2.5, depth * 0.3); // distancia de las personas al fondo (desenfoca el fondo)
    const far = near + 2;                    // profundidad de la zona de personas
    const zoneCenterDepth = near + 1;

    // Cámara: a unos 3.5 m del grupo (lente 35–50 mm)
    const camDepth = Math.min(depth - 0.5, zoneCenterDepth + 3.5);
    if (depth < far + 2.5) warnings.push("El salón es poco profundo: las personas quedarán muy cerca de la cámara o del fondo.");
    if (camDepth < zoneCenterDepth + 2.5) warnings.push("No hay suficiente espacio para la cámara. Usa un lente gran angular o aleja la zona.");

    const zoneRect = rectOnWall(backdrop, center - groupWidth / 2, center + groupWidth / 2, near, far, W, L);
    const corridor = rectOnWall(backdrop, center - groupWidth / 2 - 0.8, center + groupWidth / 2 + 0.8, 0, camDepth + 0.5, W, L);
    const camPos = toXY(backdrop, center, camDepth, W, L);
    const zoneCenter = toXY(backdrop, center, zoneCenterDepth, W, L);

    // 3) Puerta de entrada: se deja libre un área alrededor
    const entranceRect = rectOnWall(entrance, alongDim(entrance, W, L) / 2 - 1.5, alongDim(entrance, W, L) / 2 + 1.5, 0, 3, W, L);
    const blocked = [corridor, entranceRect];

    // 4) Mesas: cuadrícula escalonada que evita el pasillo de foto y la entrada
    const R = diameter / 2 + 0.6;       // radio ocupado (mesa + sillas)
    const step = 2 * R + 1.0;           // separación entre mesas (1 m de paso entre sillas)
    const rowStep = step * 0.866;       // filas escalonadas
    const margin = R + 0.5;

    // Genera una rejilla escalonada que empieza en yStart y evita las zonas bloqueadas
    const buildGrid = (yStart, xShift) => {
      const out = [];
      for (let r = 0; ; r++) {
        const y = yStart + r * rowStep;
        if (y > L - margin + 1e-9) break;
        const offset = (r % 2 ? step / 2 : 0) + xShift;
        for (let x = margin + offset; x <= W - margin + 1e-9; x += step) {
          if (blocked.some((rect) => circleHitsRect(x, y, R, rect))) continue;
          out.push({ x, y });
        }
      }
      return out;
    };

    // Prueba varias alineaciones y se queda con la que más mesas acomoda
    const rowsCount = Math.floor((L - 2 * margin) / rowStep) + 1;
    const centeredY = (L - (rowsCount - 1) * rowStep) / 2;
    const variants = [];
    for (const yStart of [margin, centeredY]) {
      for (const xShift of [0, step / 4, step / 2]) variants.push(buildGrid(yStart, xShift));
    }
    const candidates = variants.reduce((best, v) => (v.length > best.length ? v : best), []);

    // Prioriza las mesas más alejadas de la zona de foto, para dejarla despejada
    candidates.sort((a, b) =>
      Math.hypot(b.x - zoneCenter.x, b.y - zoneCenter.y) - Math.hypot(a.x - zoneCenter.x, a.y - zoneCenter.y));

    const placed = candidates.slice(0, tables);
    if (placed.length < tables) {
      warnings.push(
        `Solo caben ${placed.length} de ${tables} mesas con diámetro ${diameter} m. ` +
        "Reduce el número de mesas, usa mesas más pequeñas o un salón más grande."
      );
    }

    return { backdrop, camSide, zoneRect, corridor, camPos, zoneCenter, placed, entranceRect, R, diameter, warnings, groupWidth, camDepth, near };
  }

  /* ---------- Render: plano SVG ---------- */

  function planSVG(inp, res) {
    const { W, L, windows, entrance } = inp;
    const pad = 1.6;
    const f = (n) => Number(n.toFixed(2));
    const parts = [];

    // Sala
    parts.push(`<rect x="0" y="0" width="${W}" height="${L}" fill="var(--surface)" stroke="var(--border)" stroke-width="0.25"/>`);

    // Pasillo libre y zona de foto
    const r = (rect) => `x="${f(rect.x1)}" y="${f(rect.y1)}" width="${f(rect.x2 - rect.x1)}" height="${f(rect.y2 - rect.y1)}"`;
    parts.push(`<rect ${r(res.corridor)} fill="rgba(148,163,184,.18)" stroke="rgba(148,163,184,.6)" stroke-width="0.1" stroke-dasharray="0.4 0.3"/>`);
    parts.push(`<rect ${r(res.zoneRect)} fill="rgba(79,70,229,.25)" stroke="#4f46e5" stroke-width="0.15" stroke-dasharray="0.4 0.25"/>`);

    // Fondo (pared)
    const bw = res.backdrop;
    const bLine = { top: [0, 0, W, 0], bottom: [0, L, W, L], left: [0, 0, 0, L], right: [W, 0, W, L] }[bw];
    parts.push(`<line x1="${bLine[0]}" y1="${bLine[1]}" x2="${bLine[2]}" y2="${bLine[3]}" stroke="#334155" stroke-width="0.6"/>`);

    // Ventanas: tramo de 20%–80% de la pared elegida
    if (windows !== "none") {
      const seg = { top: [0.2 * W, 0, 0.8 * W, 0], bottom: [0.2 * W, L, 0.8 * W, L], left: [0, 0.2 * L, 0, 0.8 * L], right: [W, 0.2 * L, W, 0.8 * L] }[windows];
      parts.push(`<line x1="${f(seg[0])}" y1="${f(seg[1])}" x2="${f(seg[2])}" y2="${f(seg[3])}" stroke="#60a5fa" stroke-width="0.5"/>`);
    }

    // Entrada (hueco en la pared)
    const eSide = entrance;
    const eMid = eSide === "top" ? [W / 2, 0] : eSide === "bottom" ? [W / 2, L] : eSide === "left" ? [0, L / 2] : [W, L / 2];
    parts.push(`<rect x="${f(eMid[0] - (eSide === "left" || eSide === "right" ? 0.15 : 0.9))}" y="${f(eMid[1] - (eSide === "left" || eSide === "right" ? 0.9 : 0.15))}" width="${eSide === "left" || eSide === "right" ? 0.3 : 1.8}" height="${eSide === "left" || eSide === "right" ? 1.8 : 0.3}" fill="#8b5e34"/>`);

    // Mesas
    res.placed.forEach((t, i) => {
      parts.push(`<circle cx="${f(t.x)}" cy="${f(t.y)}" r="${f(res.R)}" fill="none" stroke="#059669" stroke-width="0.08" stroke-dasharray="0.2 0.2" opacity="0.6"/>`);
      parts.push(`<circle cx="${f(t.x)}" cy="${f(t.y)}" r="${f(res.diameter / 2)}" fill="rgba(5,150,105,.35)" stroke="#059669" stroke-width="0.12"/>`);
      parts.push(`<text x="${f(t.x)}" y="${f(t.y + 0.15)}" font-size="0.55" text-anchor="middle" fill="var(--text)">${i + 1}</text>`);
    });

    // Cámara
    const cam = res.camPos;
    parts.push(`<line x1="${f(cam.x)}" y1="${f(cam.y)}" x2="${f(res.zoneCenter.x)}" y2="${f(res.zoneCenter.y)}" stroke="#f59e0b" stroke-width="0.12" stroke-dasharray="0.4 0.3"/>`);
    parts.push(`<circle cx="${f(cam.x)}" cy="${f(cam.y)}" r="0.55" fill="#f59e0b"/>`);
    parts.push(`<text x="${f(cam.x)}" y="${f(cam.y + 0.2)}" font-size="0.6" text-anchor="middle" fill="#111">📷</text>`);

    // Etiquetas dentro del plano, al lado de cada elemento para no encimarse
    const label = (x, y, t, anchor = "middle") =>
      `<text x="${f(x)}" y="${f(y)}" font-size="0.6" text-anchor="${anchor}" fill="var(--muted)">${t}</text>`;
    parts.push(label(res.zoneRect.x2 + 0.3, (res.zoneRect.y1 + res.zoneRect.y2) / 2, "Zona de foto", "start"));
    const fondoPos = toXY(res.backdrop, 0.5, 0.9, W, L);
    parts.push(label(fondoPos.x, fondoPos.y, "Fondo", "start"));
    parts.push(label(res.camPos.x + 0.9, res.camPos.y + 0.2, "Cámara", "start"));

    const outside = {
      top: [W / 2, -0.6], bottom: [W / 2, L + 1.2], left: [-0.6, L / 2], right: [W + 0.6, L / 2],
    };
    if (windows !== "none") {
      const [ox, oy] = outside[windows];
      parts.push(label(ox, oy, "Ventanas"));
    }
    const [ex, ey] = outside[entrance];
    parts.push(label(ex, ey, "Entrada"));

    const vb = `${-pad} ${-pad} ${W + pad * 2 + 1} ${L + pad * 2 + 1}`;
    return `<svg id="plan" viewBox="${vb}" role="img" aria-label="Plano del salón con zona de foto y mesas">${parts.join("")}</svg>`;
  }

  /* ---------- Render: recomendaciones ---------- */

  function tipsFor(inp, res) {
    const tips = [];
    const { windows } = inp;

    tips.push(`<strong>Fondo:</strong> coloca la zona de foto junto a la pared <strong>${LABEL[res.backdrop]}</strong>. Es la opción con mejor combinación de luz, espacio y menos tránsito.`);

    if (windows !== "none") {
      tips.push(`<strong>Luz:</strong> la cámara queda junto a las ventanas, así el grupo recibe luz de frente. Evita sol directo fuerte: usa cortinas o fotografía con luz suave (1–2 h después del amanecer o antes del atardecer).`);
    } else {
      tips.push(`<strong>Luz:</strong> sin ventanas, usa dos luces LED a unos 45° del grupo (una principal y una de relleno) y evita luces detrás de las personas.`);
    }

    tips.push(`<strong>Fondo limpio:</strong> pared lisa o telón de color neutro. Mantén a las personas a unos ${res.near.toFixed(1)} m del fondo para que quede desenfocado.`);
    tips.push(`<strong>Cámara:</strong> a la altura del pecho, lente de 35–50 mm (equivalente), abertura f/2.8–f/4, a unos ${res.camDepth.toFixed(1)} m del fondo. Para grupos grandes, aleja la cámara o usa gran angular.`);
    tips.push(`<strong>Mesas:</strong> ${res.placed.length} mesas colocadas (ver números en el plano). Quedan fuera del pasillo de foto y de la entrada, con al menos 1 m de paso entre sillas.`);
    tips.push(`<strong>Recomendación extra:</strong> pon el centro de mesa y los decorados fuera del pasillo de foto. Si hay un fondo con logotipo o flores, colócalo en la pared de fondo, no detrás de las mesas.`);

    return tips.map((t) => `<li>${t}</li>`).join("");
  }

  /* ---------- Flujo ---------- */

  function readInputs() {
    const f = $("#form");
    const num = (v, min, max, def) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
    };
    return {
      W: num(f.width.value, 4, 60, 12),
      L: num(f.length.value, 4, 60, 10),
      windows: f.windows.value,
      entrance: f.entrance.value,
      tables: Math.round(num(f.tables.value, 0, 200, 10)),
      diameter: num(f.diameter.value, 0.6, 3, 1.5),
      people: Math.round(num(f.people.value, 2, 100, 8)),
    };
  }

  function fillForm(v) {
    const f = $("#form");
    f.width.value = v.W; f.length.value = v.L;
    f.windows.value = v.windows; f.entrance.value = v.entrance;
    f.tables.value = v.tables; f.diameter.value = v.diameter; f.people.value = v.people;
  }

  function render() {
    const inp = readInputs();
    const res = compute(inp);

    $("#summary").innerHTML = [
      ["Fondo", `Pared ${LABEL[res.backdrop]}`],
      ["Cámara", `Pared ${LABEL[res.camSide]}`],
      ["Mesas", `${res.placed.length} de ${inp.tables}`],
      ["Superficie", `${(inp.W * inp.L).toFixed(0)} m²`],
    ].map(([k, v]) => `<div class="stat"><strong>${v}</strong><span>${k}</span></div>`).join("");

    $("#plan-wrap").innerHTML = planSVG(inp, res);
    $("#tips").innerHTML = tipsFor(inp, res) +
      res.warnings.map((w) => `<li class="warn">⚠️ ${w}</li>`).join("");

    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(inp)); } catch { /* sin almacenamiento: no pasa nada */ }
  }

  function init() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (saved) fillForm(saved);
    } catch { /* ignorar datos corruptos */ }

    $("#form").addEventListener("submit", (e) => { e.preventDefault(); render(); });
    $("#form").addEventListener("input", render);
    render();
  }

  init();
})();
