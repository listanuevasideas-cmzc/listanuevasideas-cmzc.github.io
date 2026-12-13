/* ============================================================
   Capa de datos y autenticación.
   - Con SUPABASE_URL/KEY en config.js → usa Supabase (real).
   - Sin ellos → modo demostración (localStorage, sólo para probar).
   ============================================================ */
(function () {
  const cfg = window.NI_CONFIG || {};
  const live = !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && window.supabase);
  const sb = live ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY) : null;

  /* ---------- Contenido de ejemplo (se reemplaza por la base) ---------- */
  const DEMO = {
    eventos: [
      { id: 1, fecha: "2026-12-12T18:30", titulo: "Contratos de locación: cambios recientes", modalidad: "Virtual", meet: "https://meet.google.com/abc-defg-hij", costo: "Sin costo" },
      { id: 2, fecha: "2026-12-19T18:30", titulo: "Herramientas digitales para la inmobiliaria", modalidad: "Virtual", costo: "Sin costo" },
      { id: 3, fecha: "2027-02-06T10:00", titulo: "Tasación: criterios y casos prácticos", modalidad: "Virtual", meet: "https://meet.google.com/klm-nopq-rst", costo: "Sin costo" }
    ]
  };

  /* ---------- Modo demostración ---------- */
  const LS_USERS = "ni_demo_users", LS_SESSION = "ni_demo_session", LS_MSGS = "ni_demo_msgs";
  const ls = {
    get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} }
  };
  const err = (m) => ({ error: { message: m } });

  const demo = {
    async signUp({ email, password, perfil }) {
      const users = ls.get(LS_USERS, []);
      if (users.some(u => u.email === email)) return err("Ya existe una cuenta con ese email.");
      // En demo se aprueba al instante para poder recorrer el panel.
      const user = { id: String(Date.now()), email, password, perfil: { ...perfil, estado: "aprobado", rol: "colegiado" } };
      users.push(user); ls.set(LS_USERS, users);
      ls.set(LS_SESSION, user.id);
      return { data: { needsConfirmation: false } };
    },
    async signIn({ email, password }) {
      const u = ls.get(LS_USERS, []).find(u => u.email === email && u.password === password);
      if (!u) return err("Email o contraseña incorrectos.");
      ls.set(LS_SESSION, u.id); return { data: {} };
    },
    async signOut() { ls.del(LS_SESSION); },
    async resetPassword() { return { data: {} }; },
    async updatePassword(password) {
      const id = ls.get(LS_SESSION, null), users = ls.get(LS_USERS, []);
      const u = users.find(u => u.id === id); if (!u) return err("Sesión vencida.");
      u.password = password; ls.set(LS_USERS, users); return { data: {} };
    },
    async getUser() {
      const id = ls.get(LS_SESSION, null);
      const u = ls.get(LS_USERS, []).find(u => u.id === id);
      return u ? { id: u.id, email: u.email, perfil: u.perfil } : null;
    },
    async updatePerfil(cambios) {
      const id = ls.get(LS_SESSION, null);
      const users = ls.get(LS_USERS, []);
      const u = users.find(u => u.id === id); if (!u) return err("Sesión vencida.");
      Object.assign(u.perfil, cambios); ls.set(LS_USERS, users); return { data: {} };
    },
    async eventos() { return DEMO.eventos; },
    async misInscripciones() { return ls.get("ni_demo_insc", []); },
    async meetsMios() { return {}; },
    async inscribirse(f) { ls.set("ni_demo_insc", [...ls.get("ni_demo_insc", []), f.evento_id]); return { error: null }; },
    async cancelarInscripcion(id) { ls.set("ni_demo_insc", ls.get("ni_demo_insc", []).filter(x => x !== id)); return { error: null }; },
    async agenda() { return { data: [], error: null }; },
    async solicitudes() { return { data: [], error: null }; },
    async resolverSolicitud() { return { data: false, error: null }; },
    async enviarMensaje(msg) { const m = ls.get(LS_MSGS, []); m.push({ ...msg, fecha: new Date().toISOString() }); ls.set(LS_MSGS, m); return { data: {} }; }
  };

  /* ---------- Supabase ---------- */
  // La sesión se comparte entre pestañas: si en otra se entra con otra cuenta, esta página
  // se recarga para no seguir mostrando permisos que ya no corresponden.
  let cuenta = null;
  sb?.auth.onAuthStateChange((_, s) => { if (cuenta && s && s.user.id !== cuenta) { cuenta = null; location.reload(); } });
  // Si las reglas de la base no dejan tocar la fila, no hay error: se detecta porque no vuelve ninguna
  const confirmar = async (consulta) => {
    const { data, error } = await consulta.select("id");
    if (error || data.length) return { error };
    return { error: { message: "tu sesión no tiene permiso de administrador. Salí y volvé a ingresar con la cuenta de administrador." } };
  };
  const real = {
    async signUp({ email, password, perfil }) {
      const { error } = await sb.auth.signUp({
        email, password,
        options: { data: perfil, emailRedirectTo: new URL("panel.html", location.href).href }
      });
      if (error) return { error };
      const { data: s } = await sb.auth.getSession();
      return { data: { needsConfirmation: !s.session } };
    },
    async signIn({ email, password }) { return sb.auth.signInWithPassword({ email, password }); },
    async signOut() { await sb.auth.signOut(); },
    async resetPassword(email) {
      return sb.auth.resetPasswordForEmail(email, { redirectTo: new URL("panel.html?vista=nueva-clave", location.href).href });
    },
    async updatePassword(password) { return sb.auth.updateUser({ password }); },
    async getUser() {
      const { data } = await sb.auth.getUser();
      if (!data.user) return null;
      cuenta = data.user.id;
      const { data: perfil } = await sb.from("perfiles").select("*").eq("id", data.user.id).single();
      return { id: data.user.id, email: data.user.email, perfil: perfil || { estado: "pendiente" } };
    },
    async updatePerfil(cambios) {
      const { data } = await sb.auth.getUser();
      return sb.from("perfiles").update(cambios).eq("id", data.user.id);
    },
    async eventos() {
      const { data } = await sb.from("eventos").select("*").gte("fecha", new Date().toISOString()).order("fecha");
      return data || [];
    },
    // Se filtra por usuario porque el administrador puede leer las inscripciones de todos
    async misInscripciones() {
      const { data: s } = await sb.auth.getSession();
      const { data } = await sb.from("inscripciones").select("evento_id").eq("user_id", s.session.user.id);
      return (data || []).map(x => x.evento_id);
    },
    // Links de Meet: la base sólo devuelve los de los cursos en los que estoy inscripto (el administrador ve todos)
    async meetsMios() {
      const { data } = await sb.from("eventos_meet").select("evento_id, meet");
      return Object.fromEntries((data || []).map(x => [x.evento_id, x.meet]));
    },
    async inscribirse(fila) { return sb.from("inscripciones").insert(fila); },
    async cancelarInscripcion(eventoId) {
      const { data: s } = await sb.auth.getSession();
      return sb.from("inscripciones").delete().eq("evento_id", eventoId).eq("user_id", s.session.user.id);
    },
    async agenda() { const { data, error } = await sb.rpc("agenda"); return { data: data || [], error }; },
    async solicitudes() { const { data, error } = await sb.rpc("solicitudes_pendientes"); return { data: data || [], error }; },
    async resolverSolicitud(id, aprobar) { return sb.rpc("resolver_solicitud", { solicitud: id, aprobar }); },
    async enviarMensaje(msg) { return sb.from("mensajes").insert(msg); },

    /* --- Administración (la base rechaza todo esto si el usuario no es admin) --- */
    admin: {
      async perfiles() { const { data, error } = await sb.from("perfiles").select("*").order("creado", { ascending: false }); return { data: data || [], error }; },
      async setPerfil(id, cambios) { return confirmar(sb.from("perfiles").update(cambios).eq("id", id)); },
      async todas(tabla, orden, asc) { const { data, error } = await sb.from(tabla).select("*").order(orden, { ascending: !!asc }); return { data: data || [], error }; },
      async guardar(tabla, fila) {
        const { id, ...resto } = fila;
        return confirmar(id ? sb.from(tabla).update(resto).eq("id", id) : sb.from(tabla).insert(resto));
      },
      async borrar(tabla, id) { return confirmar(sb.from(tabla).delete().eq("id", id)); },
      async meets() { const { data } = await sb.from("eventos_meet").select("evento_id, meet"); return Object.fromEntries((data || []).map(x => [x.evento_id, x.meet])); },
      // Guarda el curso y su link de Meet (que vive en otra tabla protegida)
      async guardarCurso(fila) {
        const { id, meet, ...resto } = fila;
        let eventoId = id;
        if (id) { const r = await confirmar(sb.from("eventos").update(resto).eq("id", id)); if (r.error) return r; }
        else { const { data, error } = await sb.from("eventos").insert(resto).select("id").single(); if (error) return { error }; eventoId = data.id; }
        return sb.from("eventos_meet").upsert({ evento_id: eventoId, meet });
      },
      async inscripciones() { const { data, error } = await sb.from("inscripciones").select("*").order("creado"); return { data: data || [], error }; },
      async subirImagen(blob) {
        const nombre = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
        const { error } = await sb.storage.from("cursos").upload(nombre, blob, { contentType: "image/jpeg", cacheControl: "31536000" });
        return error ? { error } : { url: sb.storage.from("cursos").getPublicUrl(nombre).data.publicUrl };
      },
      // Manda el email de "tu acceso ya está habilitado" desde la casilla del sitio
      async avisarAcceso(id) {
        const { data, error } = await sb.functions.invoke("avisar-acceso", { body: { id } });
        if (!error) return { data };
        const detalle = await error.context?.json?.().catch(() => null);
        return { error: { message: detalle?.error || "No se pudo enviar." } };
      },
      // Envía la respuesta a un mensaje desde la casilla del sitio
      async responderMensaje(id, texto) {
        const { data, error } = await sb.functions.invoke("responder-mensaje", { body: { id, texto } });
        if (!error) return { data };
        const detalle = await error.context?.json?.().catch(() => null);
        return { error: { message: detalle?.error || "No se pudo enviar." } };
      },
      // Elimina la cuenta por completo (acceso, perfil e inscripciones). La base sólo se lo permite al administrador.
      async eliminarUsuario(id) { return sb.rpc("eliminar_usuario", { usuario: id }); },
      async enviarCurso(id, prueba) {
        const { data, error } = await sb.functions.invoke("enviar-curso", { body: { id, prueba } });
        if (!error) return { data };
        const detalle = await error.context?.json?.().catch(() => null);
        return { error: { message: detalle?.error || "No se pudo enviar." } };
      }
    }
  };

  window.NI = Object.assign({ live }, live ? real : demo);
})();

/* ---------- Utilidades compartidas ---------- */
window.NIu = {
  esc(s) { return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); },
  fecha(iso, opts) {
    const d = new Date(iso.length === 10 ? iso + "T12:00" : iso);
    return d.toLocaleDateString("es-AR", opts || { day: "numeric", month: "long", year: "numeric" });
  },
  hora(iso) { return new Date(iso).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false }); },
  pesos(n) { return n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 }); },
  // Sólo deja pasar enlaces http(s); cualquier otra cosa devuelve ""
  url(v) { try { const x = new URL(String(v || "").trim()); return /^https?:$/.test(x.protocol) ? x.href : ""; } catch (e) { return ""; } },
  // Número para wa.me: los celulares argentinos van como 54 9 + área + número (sin 0 ni 15)
  whatsapp(t) {
    const s = String(t || "").trim(); let d = s.replace(/\D/g, "");
    if (d.startsWith("00")) d = d.slice(2);
    else if (s.startsWith("+") && !d.startsWith("54")) return d; // otro país
    if (d.startsWith("54") && d.length >= 12) d = d.slice(2).replace(/^9/, "");
    d = d.replace(/^0/, "");
    if (d.length === 10 && d.startsWith("15")) d = "11" + d.slice(2);
    if (d.length === 12) d = d.replace(/^(11|\d{3,4}?)15/, "$1");
    return "549" + d;
  },
  iniciales(n) { return String(n || "").split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0].toUpperCase()).join(""); }
};
