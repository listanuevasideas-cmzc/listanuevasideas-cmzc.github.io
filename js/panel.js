/* Panel privado */
document.addEventListener("DOMContentLoaded", async () => {
  const $ = (s) => document.querySelector(s), u = window.NIu, cfg = window.NI_CONFIG;
  const say = (el, type, msg) => { el.className = "alert show " + type; el.textContent = msg; };
  const logout = async () => { await NI.signOut(); location.href = "index.html"; };

  // Link de invitación a un curso (panel.html?curso=12): se recuerda aunque haya que ingresar o registrarse antes
  const CURSO = "ni_curso";
  const pedido = new URLSearchParams(location.search).get("curso");
  if (/^\d+$/.test(pedido || "")) { try { localStorage.setItem(CURSO, pedido); } catch (e) {} }

  const user = await NI.getUser();
  if (!user) {
    // Si venimos de un link de email vencido o ya usado, Supabase lo indica en la dirección
    const linkInvalido = /error_code=|error=access_denied/.test(location.hash + location.search);
    location.replace("acceso.html" + (linkInvalido ? "?aviso=link-vencido" : ""));
    return;
  }

  if (!NI.live) document.body.insertAdjacentHTML("beforeend", '<div class="demo-bar float">Modo demostración · contenido de ejemplo</div>');

  const p = user.perfil || {};
  if (p.estado !== "aprobado") {
    $("#app").replaceWith($("#tplPendiente").content.cloneNode(true));
    document.querySelector("[data-logout]").onclick = logout;
    // Recién confirmó el email desde el enlace: decírselo
    if (p.estado === "pendiente" && /type=signup/.test(window.NI_LLEGADA || "")) {
      document.querySelector(".status-card h1").textContent = "¡Email confirmado!";
      document.querySelector(".status-card p").textContent = "Ahora verificamos tu matrícula. Cuando habilitemos tu acceso te avisamos por email.";
    }
    if (p.estado === "rechazado") {
      document.querySelector(".status-card h1").textContent = "No pudimos verificar tu matrícula";
      document.querySelector(".status-card p").textContent = "Si creés que es un error, escribinos desde el formulario de contacto del sitio con tu número de matrícula.";
    }
    document.body.classList.add("ready");
    return;
  }

  /* ---------- Usuario ---------- */
  const nombre = [p.nombre, p.apellido].filter(Boolean).join(" ") || user.email;
  $("#avatar").textContent = u.iniciales(nombre) || "·";
  $("#whoName").textContent = nombre;
  $("#whoMat").textContent = p.matricula ? "Matrícula " + p.matricula : "";
  const h = new Date().getHours();
  $("#hola").textContent = (h < 12 ? "Buen día" : h < 20 ? "Buenas tardes" : "Buenas noches") + (p.nombre ? ", " + p.nombre : "");
  $("#logout").onclick = logout;
  document.querySelector("[data-salir]").onclick = logout;

  /* ---------- Navegación ---------- */
  const esAdmin = p.rol === "admin" && !!NI.admin;
  const views = ["inicio", "modelos", "calculadoras", "capacitaciones", "consultas", "perfil"].concat(esAdmin ? ["admin"] : []);
  if (esAdmin) document.querySelectorAll("[data-admin]").forEach(el => el.hidden = false);
  const conAgenda = esAdmin || p.ver_agenda === true;
  if (conAgenda) { views.push("agenda"); document.querySelectorAll("[data-agenda]").forEach(el => el.hidden = false); }
  // El administrador aprueba desde Administración; el Colaborador, desde "Registros pendientes"
  const esColab = !esAdmin && p.ver_agenda === true;
  if (esColab) {
    views.push("solicitudes", "admin"); document.querySelectorAll("[data-colab]").forEach(el => el.hidden = false);
    // El Colaborador también ve y responde los mensajes: usa la sección de Administración sólo con Mensajes
    document.querySelectorAll("[data-admin]").forEach(el => el.hidden = false);
    $("#navAdmTxt").textContent = "Mensajes";
    document.querySelector('a[href="#admin"] use').setAttribute("href", "#i-mail");
    $("#v-admin .view-head").innerHTML = "<h1>Mensajes</h1><p>Lo que llega del formulario de contacto y de Consultas y propuestas. Las respuestas salen desde hola@corredorespublicos.com.ar.</p>";
  }
  const side = $("#sidebar"), scrim = $("#scrim");
  const closeSide = () => { side.classList.remove("open"); scrim.classList.remove("show"); };
  $("#openSide").onclick = () => { side.classList.add("open"); scrim.classList.add("show"); };
  scrim.onclick = closeSide;
  let alRutear = () => {};
  const route = () => {
    const h = location.hash.slice(1), curso = /^curso-(\d+)$/.exec(h);
    const v = curso ? "curso" : views.includes(h) ? h : "inicio";
    document.querySelectorAll(".view").forEach(el => el.classList.toggle("active", el.id === "v-" + v));
    document.querySelectorAll("#sideNav a").forEach(a => a.classList.toggle("active", a.getAttribute("href") === "#" + (curso ? "capacitaciones" : v)));
    closeSide(); scrollTo(0, 0); alRutear();
  };
  // Al volver del mail de "Olvidé mi contraseña", Supabase pisa el #... de la dirección con los
  // datos de la sesión (ya leídos en getUser). Detectamos ese caso y abrimos Mi perfil.
  const params = new URLSearchParams(location.search);
  const vieneDeRecuperar = params.get("vista") === "nueva-clave" || /type=recovery/.test(location.hash);
  if (vieneDeRecuperar || params.has("vista")) history.replaceState(null, "", location.pathname + (vieneDeRecuperar ? "#perfil" : location.hash));
  addEventListener("hashchange", route); route();
  document.body.classList.add("ready");

  /* ---------- Contenido ---------- */
  let events = [];

  const dateChip = (iso) => { const d = new Date(iso); return `<div class="date-chip"><span>${d.toLocaleDateString("es-AR", { month: "short" }).replace(".", "")}</span><b>${d.getDate()}</b></div>`; };
  const empty = (t) => `<li class="empty">${t}</li>`;

  /* ---------- Agenda ---------- */
  let contactos = [], agError = false, refrescarAdmin = null, agTipo = "todos", agPartido = "";
  const sinAcentos = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const renderAgenda = () => {
    const q = sinAcentos($("#agBuscar").value.trim());
    const partidos = [...new Set(contactos.map(c => c.partido).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
    if (!partidos.includes(agPartido)) agPartido = "";
    $("#agPartido").innerHTML = '<option value="">Todos los partidos</option>' + partidos.map(x => `<option${x === agPartido ? " selected" : ""}>${u.esc(x)}</option>`).join("");
    const base = contactos.filter(c => (!q || sinAcentos([c.nombre, c.telefono, c.email, c.matricula, c.partido, c.etiqueta, c.notas].join(" ")).includes(q)) && (!agPartido || c.partido === agPartido));
    const grupos = { todos: ["Todos", () => true], registrado: ["Registrados", c => c.origen === "registrado"], manual: ["Agregados a mano", c => c.origen === "manual"] };
    $("#agTipos").innerHTML = Object.entries(grupos).map(([k, [l, f]]) => `<button class="chip" data-agtipo="${k}" aria-pressed="${agTipo === k}">${l} <span class="muted">${base.filter(f).length}</span></button>`).join("");
    const lista = base.filter(grupos[agTipo][1]);
    const tel = (t) => `<a href="https://wa.me/${u.whatsapp(t)}" target="_blank" rel="noopener" title="Escribir por WhatsApp">${u.esc(t)}</a>`;
    $("#agLista").innerHTML = agError ? empty("No se pudo cargar la agenda.") : lista.map(c => `<li class="adm-row"><div class="adm-main">
      <div class="t">${u.esc(c.nombre || "(sin nombre)")} ${c.etiqueta ? `<span class="tag sand">${u.esc(c.etiqueta)}</span>` : ""}</div>
      <div class="s">${[c.telefono ? tel(c.telefono) : "", c.email ? `<a href="mailto:${encodeURIComponent(c.email)}">${u.esc(c.email)}</a>` : "", c.matricula ? "Matrícula " + u.esc(c.matricula) : "", u.esc(c.partido || "")].filter(Boolean).join(" · ")}</div>
      ${c.notas ? `<div class="s">${u.esc(c.notas)}</div>` : ""}</div><div class="adm-acc">${c.telefono ? `<a class="btn sm wa" href="https://wa.me/${u.whatsapp(c.telefono)}" target="_blank" rel="noopener">Contactar por WhatsApp</a>` : ""}${esAdmin ? `<button class="btn sm ghost danger" data-quitar="${contactos.indexOf(c)}">Eliminar</button>` : ""}</div></li>`).join("") || empty(contactos.length ? "No hay coincidencias." : "La agenda está vacía.");
  };
  $("#agBuscar").addEventListener("input", renderAgenda);
  $("#agPartido").addEventListener("change", (e) => { agPartido = e.target.value; renderAgenda(); });
  $("#agTipos").addEventListener("click", (e) => { const b = e.target.closest("[data-agtipo]"); if (b) { agTipo = b.dataset.agtipo; renderAgenda(); } });
  // Eliminar (sólo administrador): un contacto cargado a mano se borra; uno registrado sale de la agenda y conserva su cuenta
  $("#agLista").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-quitar]"); if (!b || !esAdmin) return;
    const c = contactos[+b.dataset.quitar], manual = c.origen === "manual";
    if (!confirm(manual ? `¿Eliminar a ${c.nombre}? No se puede deshacer.` : `¿Eliminar a ${c.nombre} de la agenda? Su cuenta sigue activa y podés volver a agregarlo desde Administración → Matriculados.`)) return;
    b.disabled = true;
    const { error } = manual ? await NI.admin.borrar("contactos", c.id) : await NI.admin.setPerfil(c.perfil_id, { oculto_agenda: true });
    if (error) { b.disabled = false; return alert("No se pudo eliminar. Probá de nuevo."); }
    await cargarAgenda();
    if (refrescarAdmin) await refrescarAdmin();
  });
  const cargarAgenda = async () => {
    if (!conAgenda) return;
    const { data, error } = await NI.agenda();
    contactos = data; agError = !!error; renderAgenda();
  };

  /* ---------- Registros pendientes (Colaborador) ---------- */
  let solicitudes = [];
  const cargarSolicitudes = async () => {
    if (!esColab) return;
    const { data, error } = await NI.solicitudes();
    solicitudes = data;
    $("#solBadge").hidden = !data.length; $("#solBadge").textContent = data.length;
    $("#solLista").innerHTML = error ? empty("No se pudieron cargar los registros.") : data.map(s => `<li class="adm-row"><div class="adm-main">
      <div class="t">${u.esc([s.nombre, s.apellido].filter(Boolean).join(" ") || "(sin nombre)")}</div>
      <div class="s">Matrícula <b>${u.esc(s.matricula || "—")}</b> · ${u.esc(s.partido || "—")} · ${u.esc(s.email || "")}${s.telefono ? " · " + u.esc(s.telefono) : ""} · registrado el ${u.fecha(s.creado, { day: "numeric", month: "short", year: "numeric" })}</div></div>
      <div class="adm-acc"><button class="btn sm" data-sol="${u.esc(s.id)}" data-ok="1">Aprobar</button><button class="btn sm ghost" data-sol="${u.esc(s.id)}">Rechazar</button></div></li>`).join("") || empty("No hay registros pendientes.");
  };
  $("#solLista").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-sol]"); if (!b) return;
    const s = solicitudes.find(x => x.id === b.dataset.sol), aprobar = !!b.dataset.ok;
    const quien = [s.nombre, s.apellido].filter(Boolean).join(" ") || s.email;
    if (!confirm(`¿${aprobar ? "Aprobar" : "Rechazar"} a ${quien}?`)) return;
    b.disabled = true;
    const { data, error } = await NI.resolverSolicitud(s.id, aprobar);
    if (error) say($("#solAlert"), "error", "No se pudo guardar. Probá de nuevo.");
    else say($("#solAlert"), "ok", data ? `${quien} quedó ${aprobar ? "aprobado/a" : "rechazado/a"}.` : "Ese registro ya había sido resuelto.");
    await Promise.all([cargarSolicitudes(), cargarAgenda()]);
  });

  /* ---------- Capacitaciones e inscripción ---------- */
  let inscripto = new Set(), meets = {};
  const cuandoEv = (e) => `${u.fecha(e.fecha, { weekday: "long", day: "numeric", month: "long" })} · ${u.hora(e.fecha)} h`;
  const imgEv = (e) => u.url(e.imagen) ? `<img class="curso-img" src="${u.esc(u.url(e.imagen))}" alt="">` : "";

  const renderCurso = () => {
    const m = /^#curso-(\d+)$/.exec(location.hash); if (!m) return;
    const e = events.find(x => String(x.id) === m[1]), caja = $("#cursoBody");
    if (!e) { caja.innerHTML = '<div class="panel empty">Esta capacitación ya no está disponible. <a href="#capacitaciones">Ver las próximas</a></div>'; return; }
    const ya = inscripto.has(e.id);
    const meet = ya && /^https:\/\/meet\.google\.com\//i.test(meets[e.id] || "") ? u.url(meets[e.id]) : "";
    caja.innerHTML = `<article class="panel curso">${imgEv(e)}<div class="curso-cuerpo">
      <h1>${u.esc(e.titulo)}</h1>
      <p class="curso-datos">${[cuandoEv(e), "Virtual · Google Meet", e.costo].filter(Boolean).map(u.esc).join(" · ")}</p>
      ${e.encabezado ? `<p class="curso-texto">${u.esc(e.encabezado)}</p>` : ""}
      <div class="alert" id="cursoAlert" role="status"></div>
      ${ya ? `<p><span class="tag ok">Ya estás inscripto/a</span></p>
        ${meet ? `<p><a class="btn" href="${u.esc(meet)}" target="_blank" rel="noopener">Entrar a la clase por Google Meet</a></p><p class="muted">Se abre en una pestaña nueva. Entrá unos minutos antes del horario.</p>` : `<p class="muted">El link de Google Meet va a aparecer acá antes de la clase.</p>`}
        <button type="button" class="btn sm ghost danger" id="cursoCancelar">Cancelar mi inscripción</button>`
        : `<form id="cursoForm" class="curso-form">
        <p class="muted ancho">La clase es virtual: al inscribirte vas a ver acá el link de acceso a Google Meet.</p>
        <div class="field"><label>Nombre y apellido</label><input class="input" value="${u.esc(nombre)}" readonly></div>
        <div class="field"><label>Matrícula</label><input class="input" value="${u.esc(p.matricula || "")}" readonly></div>
        <div class="field"><label>Email</label><input class="input" value="${u.esc(user.email)}" readonly></div>
        <div class="field"><label for="cTel">Celular</label><input class="input" id="cTel" type="tel" maxlength="50" required value="${u.esc(p.telefono || "")}"></div>
        <div class="field ancho"><label for="cCom">Comentario o consulta <span class="muted">(opcional)</span></label><textarea class="input" id="cCom" rows="3" maxlength="1000"></textarea></div>
        <div class="ancho"><button type="submit" class="btn">Confirmar inscripción</button></div>
      </form>`}
    </div></article>`;
    const refresco = async (tipo, texto) => { await cargarContenido(); say($("#cursoAlert"), tipo, texto); if (refrescarAdmin) await refrescarAdmin(); };
    const form = $("#cursoForm");
    if (form) form.onsubmit = async (ev) => {
      ev.preventDefault();
      const b = form.querySelector('button[type="submit"]'); b.disabled = true;
      const { error } = await NI.inscribirse({ evento_id: e.id, telefono: $("#cTel").value.trim(), comentario: $("#cCom").value.trim() || null });
      if (error && error.code !== "23505") { b.disabled = false; return say($("#cursoAlert"), "error", "No se pudo registrar la inscripción. Probá de nuevo."); }
      await refresco("ok", "¡Listo! Tu inscripción quedó registrada.");
    };
    const cancelar = $("#cursoCancelar");
    if (cancelar) cancelar.onclick = async () => {
      if (!confirm("¿Cancelar tu inscripción a esta capacitación?")) return;
      cancelar.disabled = true;
      const { error } = await NI.cancelarInscripcion(e.id);
      if (error) { cancelar.disabled = false; return say($("#cursoAlert"), "error", "No se pudo cancelar. Probá de nuevo."); }
      await refresco("info", "Cancelaste tu inscripción.");
    };
  };

  // Carga (y recarga después de cambios en Administración)
  const cargarContenido = async () => {
    const [evs, mias, links] = await Promise.all([NI.eventos(), NI.misInscripciones(), NI.meetsMios()]);
    events = evs; inscripto = new Set(mias); meets = links;
    const evHtml = (e) => `<li class="event">${dateChip(e.fecha)}<div class="ev-cuerpo"><div class="t"><a class="ev-link" href="#curso-${e.id}">${u.esc(e.titulo)}</a></div><div class="s">${u.fecha(e.fecha, { weekday: "short", day: "numeric", month: "short" })} · ${u.hora(e.fecha)} h · Virtual · <span class="ev-ver">Ver detalles</span></div></div><span class="tag ok">${u.esc(e.costo)}</span></li>`;
    $("#homeEvents").innerHTML = events.slice(0, 3).map(evHtml).join("") || empty("No hay capacitaciones programadas.");

    $("#eventList").innerHTML = events.map(e => evHtml(e).replace("</li>", `<a class="btn sm${inscripto.has(e.id) ? " ghost" : ""}" href="#curso-${e.id}">${inscripto.has(e.id) ? "Inscripto ✓" : "Inscribirme"}</a></li>`)).join("") || empty("No hay capacitaciones programadas.");
    renderCurso();
  };
  await Promise.all([cargarContenido(), cargarAgenda(), cargarSolicitudes()]);
  if ((esAdmin || esColab) && window.initAdmin) refrescarAdmin = window.initAdmin({ user, perfil: p, refrescar: () => Promise.all([cargarContenido(), cargarAgenda()]), soloMensajes: !esAdmin });

  // Recién ahora que hay datos: dibujar el curso y, si se llegó por un link de invitación, abrirlo
  alRutear = () => { renderCurso(); if (location.hash === "#solicitudes") cargarSolicitudes(); };
  // Los pedidos de aprobación llegan en cualquier momento: se actualizan solos (cada minuto, al volver a la pestaña y al entrar a la sección)
  const alDia = () => { cargarSolicitudes().catch(() => {}); refrescarAdmin?.contadores?.().catch(() => {}); };
  setInterval(() => { if (!document.hidden) alDia(); }, 60000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) alDia(); });
  let guardado = null;
  try { guardado = localStorage.getItem(CURSO); localStorage.removeItem(CURSO); } catch (e) {}
  if (guardado) location.hash = "curso-" + guardado;
  renderCurso();

  /* ---------- Calculadoras ---------- */
  // Acepta formato argentino: "85.000", "450.000,50", "18,52" y también "18.52"
  const num = (v) => {
    const s = String(v || "").trim().replace(/[\s$%]|US/g, ""); if (!s) return NaN;
    if (s.includes(",")) return parseFloat(s.replace(/\./g, "").replace(",", "."));
    if (/^\d{1,3}(\.\d{3})+$/.test(s)) return parseFloat(s.replace(/\./g, ""));
    return parseFloat(s);
  };
  const money = (n, cur) => n.toLocaleString("es-AR", { style: "currency", currency: cur || "ARS", maximumFractionDigits: 2 });
  const line = (a, b, cls) => `<div${cls ? ` class="${cls}"` : ""}><span>${a}</span><b>${b}</b></div>`;

  const hon = () => {
    const m = num($("#hMonto").value), c = num($("#hComp").value) || 0, v = num($("#hVend").value) || 0, cur = $("#hMon").value, iva = +$("#hIva").value / 100;
    if (!(m > 0)) { $("#hRes").innerHTML = '<span class="muted" style="font-size:.9rem">Ingresá el monto para ver el cálculo.</span>'; return; }
    const hc = m * c / 100, hv = m * v / 100, t = hc + hv;
    $("#hRes").innerHTML = line(`Comprador / locatario (${c} %)`, money(hc * (1 + iva), cur)) + line(`Vendedor / locador (${v} %)`, money(hv * (1 + iva), cur)) +
      (iva ? line("IVA incluido", money(t * iva, cur)) : "") + line("Total honorarios", money(t * (1 + iva), cur), "total");
  };
  const proyectar = () => {
    const m = num($("#pMonto").value), inf = num($("#pInf").value), cada = +$("#pCada").value, plazo = +$("#pPlazo").value;
    if (!(m > 0) || isNaN(inf) || inf <= -100) { $("#pRes").innerHTML = '<span class="muted" style="font-size:.9rem">Ingresá el alquiler vigente y la variación mensual estimada.</span>'; return; }
    const [y, mo] = $("#pDesde").value.split("-").map(Number);
    const cuando = (k) => { if (!y) return `Mes ${k + 1}`; const t = new Date(y, mo - 1 + k, 1).toLocaleDateString("es-AR", { month: "long", year: "numeric" }); return t[0].toUpperCase() + t.slice(1); };
    let filas = "", total = 0, valor = m;
    for (let k = 0; k < plazo; k++) {
      if (k && k % cada === 0) {
        valor = m * Math.pow(1 + inf / 100, k);
        filas += line(`${cuando(k)} (+${((Math.pow(1 + inf / 100, cada) - 1) * 100).toLocaleString("es-AR", { maximumFractionDigits: 2 })} %)`, money(valor));
      }
      total += valor;
    }
    $("#pRes").innerHTML = line(`${cuando(0)} (actual)`, money(m)) + filas + line(`Total estimado en ${plazo} meses`, money(total), "total");
  };
  /* ---------- Actualización por índice ---------- */
  const IPC = { datos: null, error: false };            // [[fecha, valor], …] del INDEC, más nuevo primero
  const BCRA = { icl: 40, cer: 30, uva: 31 };           // números de serie en la API del BCRA
  const cache = {};
  // Los datos no se guardan: se vuelven a pedir a la fuente pasado este tiempo (y sin usar la caché del navegador)
  const VIGENCIA = 10 * 60 * 1000;
  const diaCorto = (iso) => new Date(iso + "T12:00").toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" });
  const mesLargo = (iso) => { const t = new Date(iso + "T12:00").toLocaleDateString("es-AR", { month: "long", year: "numeric" }); return t[0].toUpperCase() + t.slice(1); };
  const aviso = (t) => { $("#aRes").innerHTML = `<span class="muted" style="font-size:.9rem">${t}</span>`; };
  const resultado = (m, pct, detalle) => {
    const n = m * (1 + pct / 100);
    $("#aRes").innerHTML = (detalle || "") + line("Variación aplicada", pct.toLocaleString("es-AR", { maximumFractionDigits: 2 }) + " %") + line("Aumento", money(n - m)) + line("Nuevo alquiler", money(n), "total");
  };
  // Valor del BCRA vigente en una fecha (o el último anterior, hasta 10 días)
  const valorBCRA = async (id, fecha) => {
    const clave = id + "|" + fecha;
    if (!cache[clave] || Date.now() - cache[clave].t > VIGENCIA) {
      const d = new Date(fecha + "T12:00"); d.setDate(d.getDate() - 10);
      cache[clave] = { t: Date.now(), p: fetch(`https://api.bcra.gob.ar/estadisticas/v4.0/monetarias/${id}?desde=${d.toISOString().slice(0, 10)}&hasta=${fecha}`, { cache: "no-store" })
        .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(x => (x.results?.[0]?.detalle || []).slice().sort((p, q) => q.fecha.localeCompare(p.fecha))[0] || null)
        .catch((e) => { delete cache[clave]; throw e; }) };
    }
    return cache[clave].p;
  };
  let turno = 0;
  const alq = async () => {
    const mio = ++turno, ix = $("#aIndice").value, m = num($("#aMonto").value), nota = $("#aFuente");
    $("#aMeses").hidden = ix !== "ipc"; $("#aFechas").hidden = !BCRA[ix]; $("#aManual").hidden = ix !== "manual";

    if (ix === "manual") {
      nota.textContent = "Para índices sin consulta automática (por ejemplo CasaPropia o CVS).";
      const i = num($("#aIni").value), f = num($("#aFin").value), pct = i > 0 && f > 0 ? (f / i - 1) * 100 : num($("#aPct").value);
      if (!(m > 0) || isNaN(pct)) return aviso("Ingresá el alquiler y los índices (o la variación).");
      return resultado(m, pct);
    }
    if (ix === "ipc") {
      if (IPC.error) { nota.textContent = ""; return aviso("No se pudo consultar el IPC oficial. Probá más tarde o elegí “Otro”."); }
      if (!IPC.datos) { nota.textContent = ""; return aviso("Buscando el IPC oficial…"); }
      nota.innerHTML = `IPC nacional del INDEC, publicado hasta <b>${u.esc(mesLargo(IPC.datos[0][0]))}</b>. <a href="https://www.indec.gob.ar/indec/web/Nivel4-Tema-3-5-31" target="_blank" rel="noopener">Ver en INDEC</a>`;
      const ini = $("#aMesIni"), fin = $("#aMesFin");
      if (!(m > 0)) return aviso("Ingresá el alquiler vigente.");
      if (!ini.value || !fin.value) return aviso("Elegí el mes base y el mes final.");
      if (fin.selectedIndex >= ini.selectedIndex) return aviso("El mes final tiene que ser posterior al mes base.");
      return resultado(m, (+fin.value / +ini.value - 1) * 100);
    }
    nota.innerHTML = `${ix.toUpperCase()} diario publicado por el BCRA. <a href="https://www.bcra.gob.ar/PublicacionesEstadisticas/Principales_variables.asp" target="_blank" rel="noopener">Ver en BCRA</a>`;
    const f1 = $("#aFecIni").value, f2 = $("#aFecFin").value;
    if (!(m > 0)) return aviso("Ingresá el alquiler vigente.");
    if (!f1 || !f2) return aviso("Elegí la fecha base y la fecha final.");
    if (f2 <= f1) return aviso("La fecha final tiene que ser posterior a la fecha base.");
    aviso("Consultando el BCRA…");
    try {
      const [v1, v2] = await Promise.all([valorBCRA(BCRA[ix], f1), valorBCRA(BCRA[ix], f2)]);
      if (mio !== turno) return;                         // llegó tarde: ya se cambió algún dato
      if (!v1 || !v2) return aviso("No hay valor publicado para alguna de las fechas elegidas.");
      const val = (v) => line(`${ix.toUpperCase()} al ${diaCorto(v.fecha)}`, v.valor.toLocaleString("es-AR", { maximumFractionDigits: 4 }));
      resultado(m, (v2.valor / v1.valor - 1) * 100, val(v1) + val(v2));
    } catch (e) {
      if (mio === turno) aviso("No se pudo consultar el BCRA. Probá más tarde o elegí “Otro”.");
    }
  };
  // Fechas sugeridas: de hace tres meses a hoy
  const isoLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const hoyD = new Date();
  $("#aFecFin").value = isoLocal(hoyD);
  $("#aFecIni").value = isoLocal(new Date(hoyD.getFullYear(), hoyD.getMonth() - 3, Math.min(hoyD.getDate(), 28)));
  const fechas = () => {
    const ini = $("#fIni").value, dur = parseInt($("#fDur").value, 10), cada = +$("#fCada").value;
    if (!ini || !(dur > 0)) { $("#fRes").innerHTML = '<span class="muted" style="font-size:.9rem">Elegí la fecha de inicio.</span>'; return; }
    const [y, mo, d] = ini.split("-").map(Number);
    const addM = (k) => { const x = new Date(y, mo - 1 + k, 1); x.setDate(Math.min(d, new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate())); return x; };
    const f = (x) => x.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" });
    let out = "";
    for (let k = cada, i = 1; k < dur; k += cada, i++) out += line(`Ajuste ${i}`, f(addM(k)));
    const fin = addM(dur); fin.setDate(fin.getDate() - 1);
    $("#fRes").innerHTML = (out || line("Ajustes", "Sin ajustes en el plazo")) + line("Vencimiento", f(fin), "total");
  };
  // La estimación copia el alquiler de arriba hasta que se escriba otro
  let montoPropio = false;
  $("#pMonto").addEventListener("input", () => { montoPropio = true; });
  $("#aMonto").addEventListener("input", () => { if (!montoPropio) { $("#pMonto").value = $("#aMonto").value; proyectar(); } });
  [["#calcHon", hon], ["#calcAlq", alq], ["#calcEst", proyectar], ["#calcFechas", fechas]].forEach(([s, fn]) => { const el = $(s); el.addEventListener("input", fn); el.addEventListener("change", fn); el.addEventListener("submit", e => e.preventDefault()); fn(); });

  /* ---------- IPC oficial (INDEC, publicado en datos.gob.ar) ---------- */
  let ipcPedido = 0, infPropia = false;
  $("#pInf").addEventListener("input", () => { infPropia = true; $("#pInfNota").textContent = "Porcentaje puesto a mano."; });
  const cargarIPC = async () => {
    ipcPedido = Date.now();
    const ini = $("#aMesIni"), fin = $("#aMesFin");
    // Al refrescar se respetan los meses ya elegidos
    const elegido = (sel) => IPC.datos && sel.selectedIndex > 0 ? IPC.datos[sel.selectedIndex - 1][0] : null;
    const antesIni = elegido(ini), antesFin = elegido(fin);
    try {
      const r = await fetch("https://apis.datos.gob.ar/series/api/series/?ids=148.3_INIVELNAL_DICI_M_26&sort=desc&limit=72&format=json", { cache: "no-store" });
      if (!r.ok) throw new Error(r.status);
      const datos = (await r.json()).data.filter(d => d[1] > 0);
      if (!datos.length) throw new Error("sin datos");
      IPC.datos = datos;
      const opciones = datos.map(([f, v]) => `<option value="${Number(v)}">${u.esc(mesLargo(f))}</option>`).join("");
      ini.innerHTML = '<option value="">Elegir…</option>' + opciones;
      fin.innerHTML = '<option value="">Elegir…</option>' + opciones;
      fin.selectedIndex = 1;
      ini.selectedIndex = Math.min(4, datos.length); // por defecto, los últimos 3 meses
      const pos = (f) => datos.findIndex(d => d[0] === f) + 1;
      if (antesIni && pos(antesIni)) ini.selectedIndex = pos(antesIni);
      if (antesFin && pos(antesFin)) fin.selectedIndex = pos(antesFin);
      IPC.error = false;
      ini.disabled = fin.disabled = false;
    } catch (e) {
      if (!IPC.datos) {                                  // si ya había datos, se conservan
        IPC.error = true;
        ini.innerHTML = fin.innerHTML = '<option value="">No disponible</option>';
      }
    }
    alq();
    sugerir();
  };
  // Variación mensual sugerida para la estimación: promedio de los últimos 3 meses del índice elegido
  let turnoEst = 0;
  const sugerir = async () => {
    const mio = ++turnoEst, ix = $("#pIndice").value, nombre = ix.toUpperCase(), nota = $("#pInfNota");
    if (ix === "manual") { nota.textContent = "Escribí el porcentaje mensual que quieras suponer."; return proyectar(); }
    if (infPropia) return;                               // se respeta lo escrito a mano
    try {
      let v0, v1;
      if (ix === "ipc") {
        if (!IPC.datos || IPC.datos.length < 4) {
          if (IPC.error) throw new Error("sin IPC");
          $("#pInf").value = ""; nota.textContent = "Buscando el IPC oficial…"; return proyectar();
        }
        v1 = IPC.datos[0][1]; v0 = IPC.datos[3][1];
      } else {
        $("#pInf").value = ""; nota.textContent = "Consultando el BCRA…"; proyectar();
        const h = new Date();
        const [a, b] = await Promise.all([valorBCRA(BCRA[ix], isoLocal(new Date(h.getFullYear(), h.getMonth() - 3, Math.min(h.getDate(), 28)))), valorBCRA(BCRA[ix], isoLocal(h))]);
        if (mio !== turnoEst || infPropia) return;
        v0 = a.valor; v1 = b.valor;
      }
      $("#pInf").value = ((Math.pow(v1 / v0, 1 / 3) - 1) * 100).toFixed(2).replace(".", ",");
      nota.textContent = `Sugerida: promedio mensual de los últimos 3 meses del ${nombre}. Se puede cambiar.`;
    } catch (e) {
      if (mio !== turnoEst) return;
      $("#pInf").value = ""; nota.textContent = `No se pudo consultar el ${nombre}. Escribí el porcentaje a mano.`;
    }
    proyectar();
  };
  // Al cambiar de índice se vuelve a sugerir
  $("#pIndice").addEventListener("change", () => { infPropia = false; if ($("#pIndice").value === "manual") { $("#pInf").value = ""; } sugerir(); });
  cargarIPC();
  // Si el panel queda abierto: al volver a la pestaña o a Calculadoras se consulta de nuevo
  const refrescarIndices = () => {
    if (document.visibilityState !== "visible" || location.hash !== "#calculadoras" || Date.now() - ipcPedido < VIGENCIA) return;
    cargarIPC();
  };
  document.addEventListener("visibilitychange", refrescarIndices);
  addEventListener("hashchange", refrescarIndices);

  /* ---------- Consultas ---------- */
  $("#consForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const a = $("#consAlert"), msg = $("#consMsg").value.trim();
    if (msg.length < 10) return say(a, "error", "Contanos un poco más (al menos 10 caracteres).");
    const b = e.target.querySelector("button"); b.disabled = true;
    const { error } = await NI.enviarMensaje({ tipo: $("#consTipo").value, mensaje: msg, nombre: nombre, email: user.email, matricula: p.matricula || "" });
    b.disabled = false;
    if (error) return say(a, "error", "No se pudo enviar. Probá de nuevo en un rato.");
    e.target.reset(); say(a, "ok", "Enviado. Te respondemos por email.");
  });

  /* ---------- Perfil ---------- */
  $("#pNombre").value = nombre; $("#pMat").value = p.matricula || ""; $("#pEmail").value = user.email; $("#pTel").value = p.telefono || "";
  $("#pPartido").innerHTML = cfg.partidos.map(x => `<option${x === p.partido ? " selected" : ""}>${u.esc(x)}</option>`).join("");
  $("#perfForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if ($("#pTel").value.replace(/\D/g, "").length < 8) return say($("#perfAlert"), "error", "Ingresá tu celular, con código de área.");
    const { error } = await NI.updatePerfil({ partido: $("#pPartido").value, telefono: $("#pTel").value.trim() });
    say($("#perfAlert"), error ? "error" : "ok", error ? "No se pudieron guardar los cambios." : "Cambios guardados.");
  });
  if (vieneDeRecuperar) {
    $("#passAlert").className = "alert info show";
    $("#passAlert").textContent = "Escribí tu nueva contraseña y tocá “Cambiar contraseña”.";
    setTimeout(() => $("#pPass").focus(), 100);
  }
  $("#passForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const pw = $("#pPass").value;
    if (pw.length < 8) return say($("#passAlert"), "error", "Mínimo 8 caracteres.");
    const { error } = await NI.updatePassword(pw);
    say($("#passAlert"), error ? "error" : "ok", error ? "No se pudo cambiar la contraseña." : "Contraseña actualizada.");
    if (!error) e.target.reset();
  });
});
