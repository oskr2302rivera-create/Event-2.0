/* Sincronización con Supabase: cada dato que la app guarda se sube a la cuenta del usuario
   y los cambios de otros dispositivos llegan en tiempo real. Se carga antes que las demás pantallas. */
(() => {
  "use strict";

  const SUPABASE_URL = "https://pdlcuipcyrwttltvnoxg.supabase.co";
  const SUPABASE_KEY = "sb_publishable_sLzfRJzTGsx523KCVc6KFw_ISj-1SNp";
  const PREFIX = "organizador-eventos:";
  const TABLE = "app_state";

  // Guardamos las funciones originales para escribir datos recibidos sin volver a subirlos
  const rawSet = Storage.prototype.setItem;
  const rawRemove = Storage.prototype.removeItem;
  const rawGet = Storage.prototype.getItem;

  // Cuenta de capitán: solo ve Eventos y la etapa de Preparación
  const ROLE_KEY = "organizador-eventos:role";
  const CAPITAN_EMAIL = "capitan1@madeira-eventos.local";
  const CAPITAN_PAGES = ["index.html", "etapas.html", ""];
  const currentPage = location.pathname.split("/").pop() || "";
  if (rawGet.call(localStorage, ROLE_KEY) === "capitan" && !CAPITAN_PAGES.includes(currentPage)) {
    location.replace("etapas.html");
  }

  let client = null;
  let userId = null;
  let channel = null;
  const pending = new Map();
  let timer = null;
  let reloading = false;

  /* ---------- Estado visible (pastilla de cuenta) ---------- */

  function statusBox() {
    let box = document.getElementById("sync-status");
    if (!box) {
      box = document.createElement("button");
      box.id = "sync-status";
      box.type = "button";
      box.setAttribute("aria-live", "polite");
      box.style.cssText = "position:fixed;left:12px;bottom:12px;z-index:90;border:1px solid var(--border,#e5e7eb);background:var(--surface,#fff);color:var(--text,#1f2330);border-radius:999px;padding:8px 14px;font:600 0.85rem system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.12);cursor:pointer;min-height:40px";
      box.addEventListener("click", openPanel);
      document.body.append(box);
    }
    return box;
  }

  function setStatus(text) {
    statusBox().textContent = text;
  }

  /* ---------- Panel de inicio de sesión ---------- */

  function openPanel() {
    let dlg = document.getElementById("sync-dialog");
    if (!dlg) {
      dlg = document.createElement("dialog");
      dlg.id = "sync-dialog";
      dlg.className = "confirm";
      dlg.innerHTML = `
        <h2 style="margin-top:0">Cuenta y sincronización</h2>
        <div id="sync-body"></div>
        <menu class="dialog-actions">
          <button type="button" class="btn" id="sync-close">Cerrar</button>
        </menu>`;
      document.body.append(dlg);
      dlg.querySelector("#sync-close").addEventListener("click", () => dlg.close());
    }
    renderPanel(dlg.querySelector("#sync-body"));
    dlg.showModal();
  }

  function renderPanel(body) {
    body.replaceChildren();
    if (userId) {
      const p = document.createElement("p");
      p.textContent = "Tus datos se sincronizan con tu cuenta. Los cambios que hagas aparecen en tus otros dispositivos.";
      const out = document.createElement("button");
      out.type = "button"; out.className = "btn"; out.textContent = "Cerrar sesión en este dispositivo";
      out.addEventListener("click", async () => { await client.auth.signOut(); location.reload(); });
      const parts = [p];
      if (rawGet.call(localStorage, ROLE_KEY) !== "capitan") {
        const share = document.createElement("button");
        share.type = "button"; share.className = "btn primary"; share.style.marginBottom = "10px";
        share.textContent = "Compartir mis datos con capitán1";
        share.addEventListener("click", async () => {
          share.disabled = true;
          const { data, error } = await client.rpc("share_app_state_to", { target_email: CAPITAN_EMAIL });
          share.disabled = false;
          if (error) window.toast?.("No se pudo compartir: " + error.message, "error");
          else window.toast?.(`Datos copiados a capitán1 (${data} elementos).`, "success");
        });
        parts.push(share);
      }
      parts.push(out);
      body.append(...parts);
      return;
    }
    // Entrar con usuario y contraseña (cuentas creadas para cada persona)
    const p = document.createElement("p");
    p.textContent = "Entra con tu correo y contraseña.";
    const email = document.createElement("input");
    email.type = "email"; email.placeholder = "correo"; email.autocomplete = "username"; email.style.marginBottom = "8px";
    email.setAttribute("aria-label", "Correo");
    const pass = document.createElement("input");
    pass.type = "password"; pass.placeholder = "contraseña"; pass.autocomplete = "current-password"; pass.style.marginBottom = "10px";
    pass.setAttribute("aria-label", "Contraseña");
    const enter = document.createElement("button");
    enter.type = "button"; enter.className = "btn primary"; enter.textContent = "Entrar";
    enter.addEventListener("click", async () => {
      if (!email.value.trim() || !pass.value) { window.toast?.("Escribe correo y contraseña.", "error"); return; }
      enter.disabled = true;
      const { error } = await client.auth.signInWithPassword({ email: email.value.trim(), password: pass.value });
      enter.disabled = false;
      if (error) showMsg("No se pudo entrar: " + (error.message === "Invalid login credentials" ? "correo o contraseña incorrectos." : error.message));
      else { showMsg("Sesión iniciada."); location.reload(); }
    });

    // Enlace al correo (para cuentas con correo real)
    const link = document.createElement("button");
    link.type = "button"; link.className = "btn"; link.style.marginTop = "10px"; link.textContent = "Enviar enlace al correo";
    link.addEventListener("click", async () => {
      const addr = email.value.trim();
      if (!addr) { window.toast?.("Escribe tu correo.", "error"); return; }
      const { error } = await client.auth.signInWithOtp({ email: addr, options: { emailRedirectTo: location.href.split("#")[0] } });
      if (error) showMsg("No se pudo enviar: " + error.message);
      else showMsg("Revisa tu correo y abre el enlace.");
    });
    // Mensajes dentro del panel: los avisos de abajo quedan tapados por el panel
    const msg = document.createElement("p");
    msg.id = "sync-msg";
    msg.setAttribute("role", "alert");
    msg.style.cssText = "margin:12px 0 0;color:#b91c1c;font-weight:600";
    function showMsg(text) { msg.textContent = text; }
    body.append(p, email, pass, enter, link, msg);
  }

  /* ---------- Lectura y escritura ---------- */

  function parseValue(raw) {
    try { return JSON.parse(raw); } catch { return raw; }
  }

  // Sube una clave local a Supabase (agrupa escrituras seguidas)
  function queuePush(key, raw) {
    if (!client || !userId) return;
    pending.set(key, raw);
    clearTimeout(timer);
    timer = setTimeout(flush, 600);
  }

  async function flush() {
    if (!client || !userId || pending.size === 0) return;
    const rows = [...pending].map(([key, raw]) => ({ user_id: userId, key, value: parseValue(raw), updated_at: new Date().toISOString() }));
    pending.clear();
    const { error } = await client.from(TABLE).upsert(rows, { onConflict: "user_id,key" });
    if (error) {
      setStatus("⚠️ Sin sincronizar");
      window.toast?.("No se pudo guardar en la nube. Se reintentará al volver la conexión.", "error");
      rows.forEach((r) => pending.set(r.key, typeof r.value === "string" ? r.value : JSON.stringify(r.value)));
      return;
    }
    setStatus("☁️ Sincronizado");
  }

  // Cambios locales de la app: se guardan y se suben
  Storage.prototype.setItem = function (key, value) {
    rawSet.call(this, key, value);
    if (this === localStorage && typeof key === "string" && key.startsWith(PREFIX) && !key.endsWith("last-export")) {
      queuePush(key, String(value));
    }
  };
  Storage.prototype.removeItem = function (key) {
    rawRemove.call(this, key);
    if (this === localStorage && typeof key === "string" && key.startsWith(PREFIX) && client && userId) {
      client.from(TABLE).delete().eq("user_id", userId).eq("key", key);
    }
  };

  // Aplica un valor que llegó de la nube, sin subirlo otra vez
  function applyRemote(key, value) {
    const incoming = typeof value === "string" ? value : JSON.stringify(value);
    if (rawGet.call(localStorage, key) === incoming) return false;
    rawSet.call(localStorage, key, incoming);
    return true;
  }

  function reloadSoon(message) {
    if (reloading) return;
    reloading = true;
    window.toast?.(message, "info");
    setTimeout(() => location.reload(), 1200);
  }

  /* ---------- Arranque ---------- */

  async function pullAll() {
    const { data, error } = await client.from(TABLE).select("key, value");
    if (error) { setStatus("⚠️ Sin conexión"); return false; }
    let changed = false;
    for (const row of data) {
      if (applyRemote(row.key, row.value)) changed = true;
    }
    // Lo que hay solo en este dispositivo (datos previos) se sube a la cuenta
    const remoteKeys = new Set(data.map((r) => r.key));
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(PREFIX) && !remoteKeys.has(key)) queuePush(key, rawGet.call(localStorage, key));
    }
    if (pending.size) await flush();
    return changed;
  }

  function subscribe() {
    channel = client.channel("app-state-" + userId)
      .on("postgres_changes", { event: "*", schema: "public", table: TABLE, filter: `user_id=eq.${userId}` }, (payload) => {
        const row = payload.new;
        if (!row || !row.key) return;
        if (payload.eventType === "DELETE") return;
        if (applyRemote(row.key, row.value)) reloadSoon("Hay cambios desde otro dispositivo. Actualizando…");
      })
      .subscribe((status) => { if (status === "SUBSCRIBED") setStatus("☁️ En vivo"); });
  }

  async function start() {
    if (!window.supabase) { setStatus("☁️ Sin conexión"); return; }
    client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
    client.auth.onAuthStateChange((_event, session) => {
      userId = session?.user?.id || null;
      if (session?.user?.email === CAPITAN_EMAIL) rawSet.call(localStorage, ROLE_KEY, "capitan");
      else if (_event === "SIGNED_OUT") rawRemove.call(localStorage, ROLE_KEY);
      if (userId) {
        setStatus("☁️ Conectando…");
        pullAll().then((changed) => {
          subscribe();
          if (changed && !sessionStorage.getItem("sync-reloaded-" + location.pathname)) {
            sessionStorage.setItem("sync-reloaded-" + location.pathname, "1");
            reloadSoon("Datos sincronizados. Actualizando…");
          } else setStatus("☁️ En vivo");
        });
      } else {
        setStatus("🔒 Iniciar sesión");
      }
    });
    const { data } = await client.auth.getSession();
    if (!data.session) setStatus("🔒 Iniciar sesión");
  }

  // Carga la librería de Supabase y arranca
  const lib = document.createElement("script");
  lib.src = "vendor/supabase.js";
  lib.onload = () => start();
  lib.onerror = () => setStatus("☁️ Sin conexión");
  document.head.append(lib);
  document.addEventListener("DOMContentLoaded", () => statusBox());
})();
