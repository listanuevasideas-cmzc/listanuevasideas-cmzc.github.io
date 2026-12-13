/* ============================================================
   Administración del panel (sólo administradores).
   La seguridad real está en la base (políticas RLS): si alguien
   que no es admin intentara usar estas funciones, la base lo rechaza.
   ============================================================ */
// soloMensajes: el Colaborador usa sólo la pestaña Mensajes (ver y responder; no borrar)
window.initAdmin = function ({ user, perfil, refrescar, soloMensajes }) {
  const $ = (s) => document.querySelector(s), u = window.NIu, A = NI.admin, cfg = window.NI_CONFIG;
  const SITIO = new URL(".", location.href).href;
  const body = $("#admBody");
  let tab = soloMensajes ? "mensajes" : "colegiados", filtro = "pendiente", busqueda = "";
  if (soloMensajes) $("#admTabs").hidden = true;
  let perfiles = [], mensajes = [], filas = [], inscripciones = [];

  /* ---------- Utilidades ---------- */
  const toast = (msg, tipo) => {
    const t = document.createElement("div");
    t.className = "toast " + (tipo || "ok"); t.textContent = msg; document.body.appendChild(t);
    setTimeout(() => t.classList.add("out"), 2600); setTimeout(() => t.remove(), 3000);
  };
  const fallo = (error) => { if (error) { toast("No se pudo guardar: " + (error.message || "error"), "error"); return true; } return false; };
  const badge = (el, n) => { el.hidden = !n; el.textContent = n; };
  const ESTADO = { pendiente: ["Pendiente", "warn"], aprobado: ["Aprobado", "ok"], rechazado: ["Rechazado", ""] };
  const mailto = (to, asunto, cuerpo) => `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(cuerpo)}`;
  const toLocalInput = (iso) => { if (!iso) return ""; const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
  const hoy = () => new Date().toISOString().slice(0, 10);
  // Link de una reunión de Google Meet
  const MEET = /^https:\/\/meet\.google\.com\/[a-z0-9\/_-]+(\?\S*)?$/i;
  const esMeet = (v) => MEET.test(v) ? "" : "El link de Meet tiene que ser como https://meet.google.com/abc-defg-hij";
  // Descarga una planilla CSV (se abre en Excel o Google Sheets)
  function bajarCSV(nombre, filasCsv) {
    // Un valor que empieza con = + - @ podría ejecutarse como fórmula en la planilla: se neutraliza
    const celda = (v) => { let t = String(v ?? ""); if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; return `"${t.replace(/"/g, '""')}"`; };
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + filasCsv.map(f => f.map(celda).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
    a.download = nombre; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  async function contadores() {
    const [p, m] = await Promise.all([soloMensajes ? { data: [] } : A.perfiles(), A.todas("mensajes", "creado")]);
    perfiles = p.data; mensajes = m.data;
    const pend = perfiles.filter(x => x.estado === "pendiente").length, sinLeer = mensajes.filter(x => !x.leido).length;
    badge($("#cntPend"), pend); badge($("#cntMsg"), sinLeer); badge($("#adminBadge"), pend + sinLeer);
  }

  // Reduce la imagen antes de subirla (máximo 1200 px de ancho, JPG)
  async function achicar(archivo) {
    const img = await createImageBitmap(archivo);
    const k = Math.min(1, 1200 / img.width, 1600 / img.height), c = document.createElement("canvas");
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    return new Promise((ok) => c.toBlob(ok, "image/jpeg", .85));
  }

  /* ---------- Formulario genérico (dialog) ---------- */
  const dlg = $("#admDlg"), form = $("#admForm");
  let alGuardar = null;
  const campoHTML = (f, v) => {
    const id = "f_" + f.k, val = v ?? f.def ?? "";
    const lab = `<label for="${id}">${f.label}${f.req ? "" : ' <span class="muted">(opcional)</span>'}</label>`;
    const hint = f.hint ? `<div class="hint">${f.hint}</div>` : "";
    if (f.tipo === "check") return `<label class="check"><input type="checkbox" id="${id}" name="${f.k}" ${val ? "checked" : ""}>${f.label}</label>`;
    if (f.tipo === "imagen") return `<div class="field">${lab}${v && u.url(v) ? `<img class="curso-mini" src="${u.esc(u.url(v))}" alt="Imagen actual"><label class="check"><input type="checkbox" name="${f.k}_quitar">Quitar la imagen</label>` : ""}<input class="input" id="${id}" name="${f.k}" type="file" accept="image/jpeg,image/png,image/webp">${hint}</div>`;
    if (f.tipo === "area") return `<div class="field">${lab}<textarea class="input" id="${id}" name="${f.k}" rows="${f.rows || 5}">${u.esc(val)}</textarea>${hint}</div>`;
    const list = f.opciones ? ` list="${id}_l"` : "";
    const dl = f.opciones ? `<datalist id="${id}_l">${f.opciones.map(o => `<option value="${u.esc(o)}">`).join("")}</datalist>` : "";
    return `<div class="field">${lab}<input class="input" id="${id}" name="${f.k}" type="${f.tipo || "text"}" value="${u.esc(val)}"${list}>${dl}${hint}</div>`;
  };
  function abrirForm(titulo, campos, fila, guardar, boton) {
    $("#admDlgTitle").textContent = titulo;
    form.querySelector('button[type="submit"]').textContent = boton || "Guardar";
    $("#admFields").innerHTML = campos.map(f => campoHTML(f, f.leer ? f.leer(fila?.[f.k]) : fila?.[f.k])).join("");
    $("#admAlert").className = "alert";
    alGuardar = async () => {
      const datos = {};
      for (const f of campos) {
        const el = form.elements[f.k];
        if (f.tipo === "imagen") {
          const archivo = el.files[0];
          if (archivo) {
            const blob = await achicar(archivo).catch(() => null);
            if (!blob) return "No se pudo leer la imagen. Probá con un JPG o PNG.";
            const { url, error } = await A.subirImagen(blob);
            if (error) return "No se pudo subir la imagen: " + error.message;
            datos[f.k] = url;
          } else datos[f.k] = form.elements[f.k + "_quitar"]?.checked ? null : fila?.[f.k] ?? null;
          continue;
        }
        let v = f.tipo === "check" ? el.checked : el.value.trim();
        if (f.req && !v) return f.label + " es obligatorio.";
        if (f.tipo === "url" && v && !u.url(v)) return "El enlace de “" + f.label + "” tiene que empezar con https://";
        if (f.valida && v) { const m = f.valida(v); if (m) return m; }
        if (f.escribir) v = f.escribir(v);
        datos[f.k] = v === "" ? null : v;
      }
      if (fila?.id) datos.id = fila.id;
      return guardar(datos);
    };
    dlg.showModal();
    setTimeout(() => form.querySelector("input,textarea")?.focus(), 30);
  }
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const b = form.querySelector('button[type="submit"]'); b.disabled = true;
    const err = await alGuardar();
    b.disabled = false;
    if (err) { $("#admAlert").className = "alert error show"; $("#admAlert").textContent = err; return; }
    dlg.close();
  });
  $("#admDlgClose").onclick = $("#admDlgCancel").onclick = () => dlg.close();

  /* ---------- Definición de las tablas de contenido ---------- */
  const TABLAS = {
    contactos: {
      titulo: "Contactos", nuevo: "Nuevo contacto", orden: "nombre", asc: true,
      campos: [
        { k: "nombre", label: "Nombre y apellido", req: true },
        { k: "telefono", label: "Teléfono", tipo: "tel" },
        { k: "email", label: "Email", tipo: "email" },
        { k: "etiqueta", label: "Etiqueta", opciones: ["Colegio", "Proveedor", "Profesional", "Organismo", "Prensa"] },
        { k: "notas", label: "Notas", tipo: "area", rows: 3 }
      ],
      fila: (c) => `<div class="t">${u.esc(c.nombre)} ${c.etiqueta ? `<span class="tag sand">${u.esc(c.etiqueta)}</span>` : ""}</div><div class="s">${[c.telefono, c.email].filter(Boolean).map(u.esc).join(" · ")}</div>`
    },
    eventos: {
      titulo: "Capacitaciones", nuevo: "Nueva capacitación", orden: "fecha",
      campos: [
        { k: "titulo", label: "Título", req: true },
        { k: "fecha", label: "Fecha y hora", tipo: "datetime-local", req: true, leer: toLocalInput, escribir: (v) => v ? new Date(v).toISOString() : v },
        { k: "meet", label: "Link de Google Meet", tipo: "url", req: true, valida: esMeet, hint: "Los cursos son virtuales. Pegá el link de la reunión (https://meet.google.com/abc-defg-hij). Lo ven sólo los inscriptos en ese curso (y vos)." },
        { k: "costo", label: "Costo", def: "Sin costo" },
        { k: "encabezado", label: "Encabezado", tipo: "area", rows: 5, hint: "Texto de presentación del curso. Se ve en el formulario de inscripción y en el email." },
        { k: "imagen", label: "Imagen del curso", tipo: "imagen" }
      ],
      fila: (e) => `<div class="t">${u.esc(e.titulo)}</div><div class="s">${u.fecha(e.fecha, { weekday: "short", day: "numeric", month: "short", year: "numeric" })} · ${u.hora(e.fecha)} h · Virtual${new Date(e.fecha) > new Date() && !e.meet ? ' · <span class="tag warn">Falta el link de Meet</span>' : ""}${new Date(e.fecha) < new Date() ? ' · <span class="tag">Ya pasó</span>' : ""}${new Date(e.fecha) > new Date() ? (conVista.has(e.id) ? " · Vista previa lista" : " · Vista previa en preparación") : ""}${e.enviado ? " · Enviado por email el " + u.fecha(e.enviado, { day: "numeric", month: "short" }) : ""}</div>`,
      acciones: (e) => `<button class="btn sm" data-acc="inscriptos" data-id="${e.id}">Inscriptos (${inscripciones.filter(i => i.evento_id === e.id).length})</button>${new Date(e.fecha) > new Date() ? `<button class="btn sm ghost" data-acc="prueba" data-id="${e.id}">Enviarme una prueba</button><button class="btn sm ghost" data-acc="enviar" data-id="${e.id}"><svg><use href="#i-mail"/></svg>Enviar por email</button><button class="btn sm ghost" data-acc="copiar" data-id="${e.id}">Copiar link</button>` : ""}`
    }
  };

  /* ---------- Vistas ---------- */
  function vistaColegiados() {
    const q = busqueda.toLowerCase();
    const lista = perfiles.filter(p => (filtro === "todos" || p.estado === filtro) &&
      (!q || [p.nombre, p.apellido, p.matricula, p.email, p.partido].join(" ").toLowerCase().includes(q)));
    const chips = [["pendiente", "Pendientes"], ["aprobado", "Aprobados"], ["rechazado", "Rechazados"], ["todos", "Todos"]]
      .map(([k, l]) => `<button class="chip" data-filtro="${k}" aria-pressed="${filtro === k}">${l} <span class="muted">${k === "todos" ? perfiles.length : perfiles.filter(p => p.estado === k).length}</span></button>`).join("");
    body.innerHTML = `
      <div class="toolbar"><input class="input" id="admBuscar" placeholder="Buscar por nombre, matrícula o email" value="${u.esc(busqueda)}">${chips}</div>
      <div class="panel"><ul class="list adm-list">${lista.map(p => {
        const [txt, cls] = ESTADO[p.estado] || [p.estado, ""];
        const nombre = [p.nombre, p.apellido].filter(Boolean).join(" ") || "(sin nombre)";
        const yo = p.id === user.id;
        const acciones = [];
        if (p.estado !== "aprobado") acciones.push(`<button class="btn sm" data-acc="aprobar" data-id="${p.id}">Aprobar</button>`);
        if (p.estado === "pendiente") acciones.push(`<button class="btn sm ghost" data-acc="rechazar" data-id="${p.id}">Rechazar</button>`);
        if (p.estado === "aprobado" && p.email) acciones.push(`<button class="btn sm ghost" data-acc="avisar" data-id="${p.id}"><svg><use href="#i-mail"/></svg>${p.acceso_avisado ? "Avisar de nuevo" : "Avisar"}</button>`);
        if (p.estado === "aprobado" && p.rol !== "admin") acciones.push(`<select class="input perfil-sel" data-perfil="${p.id}" aria-label="Perfil de ${u.esc(nombre)}">
          <option value="colegiado"${p.ver_agenda ? "" : " selected"}>Matriculado/a</option>
          <option value="colaborador"${p.ver_agenda ? " selected" : ""}>Colaborador</option></select>`);
        acciones.push(`<button class="btn sm ghost" data-acc="editarperfil" data-id="${p.id}">Editar datos</button>`);
        if (p.oculto_agenda) acciones.push(`<button class="btn sm ghost" data-acc="mostrar" data-id="${p.id}">Volver a la agenda</button>`);
        if (p.estado === "aprobado" && !yo) acciones.push(`<button class="btn sm ghost" data-acc="suspender" data-id="${p.id}">Quitar acceso</button>`);
        if (!yo && p.rol !== "admin") acciones.push(`<button class="btn sm ghost danger" data-acc="eliminarcuenta" data-id="${p.id}">Eliminar</button>`);
        return `<li class="adm-row">
          <div class="adm-main">
            <div class="t">${u.esc(nombre)} ${p.rol === "admin" ? '<span class="tag">Administrador</span>' : p.ver_agenda ? '<span class="tag sand">Colaborador</span>' : '<span class="tag">Matriculado/a</span>'} <span class="tag ${cls}">${txt}</span>${p.acceso_avisado ? ` <span class="tag ok">Avisado el ${u.fecha(p.acceso_avisado, { day: "numeric", month: "short" })}</span>` : ""}</div>
            <div class="s">Matrícula <b>${u.esc(p.matricula || "—")}</b> · ${u.esc(p.partido || "—")} · ${u.esc(p.email || "")}${p.telefono ? " · " + u.esc(p.telefono) : ""} · registrado el ${u.fecha(p.creado, { day: "numeric", month: "short", year: "numeric" })}</div>
          </div>
          <div class="adm-acc">${acciones.join("")}</div>
        </li>`;
      }).join("") || '<li class="empty">No hay matriculados/as en esta lista.</li>'}</ul></div>
      <p class="note">Para aprobar, verificá primero que la matrícula figure en el padrón del Colegio. Al aprobar, la persona recibe sola un email desde hola@corredorespublicos.com.ar diciéndole que ya puede ingresar. “Avisar” sirve para reenviarlo.</p>`;
    const inp = $("#admBuscar");
    inp.oninput = () => { busqueda = inp.value; const pos = inp.selectionStart; vistaColegiados(); const n = $("#admBuscar"); n.focus(); n.setSelectionRange(pos, pos); };
  }

  async function vistaTabla(nombre) {
    const T = TABLAS[nombre];
    body.innerHTML = '<div class="panel empty">Cargando…</div>';
    const { data } = await A.todas(nombre, T.orden, T.asc);
    filas = data;
    if (nombre === "eventos") {
      const meets = await A.meets();
      filas.forEach(f => { f.meet = meets[f.id] || ""; });
      inscripciones = (await A.inscripciones()).data;
      await buscarVistas(filas.filter(f => new Date(f.fecha) > new Date()));
    }
    body.innerHTML = `
      <div class="toolbar"><button class="btn sm" data-acc="nuevo">+ ${T.nuevo}</button></div>
      <div class="panel"><ul class="list adm-list">${filas.map(f => `<li class="adm-row"><div class="adm-main">${T.fila(f)}</div>
        <div class="adm-acc">${T.acciones ? T.acciones(f) : ""}<button class="btn sm ghost" data-acc="editar" data-id="${f.id}">Editar</button><button class="btn sm ghost danger" data-acc="borrar" data-id="${f.id}">Borrar</button></div></li>`).join("")
        || `<li class="empty">Todavía no hay ${T.titulo.toLowerCase()}. Tocá “${T.nuevo}”.</li>`}</ul></div>`;
  }

  /* ---------- Inscriptos a un curso ---------- */
  // curso.html tiene los datos de vista previa para WhatsApp y de ahí pasa al formulario
  // curso/N.html lo arma GitHub con título e imagen del curso; hasta que exista se usa el link genérico
  const conVista = new Set();
  const linkCurso = (ev) => conVista.has(ev.id) ? `${SITIO}curso/${ev.id}.html` : `${SITIO}curso.html?c=${ev.id}`;
  const buscarVistas = (lista) => Promise.all(lista.map(async (ev) => {
    try { if ((await fetch(`${SITIO}curso/${ev.id}.html`, { method: "HEAD", cache: "no-store" })).ok) conVista.add(ev.id); } catch (e) {}
  }));
  const waCurso = (ev, x, recordatorio) => {
    if (!x.telefono) return '<span class="muted">Sin celular cargado</span>';
    const cuando = `${u.fecha(ev.fecha, { weekday: "long", day: "numeric", month: "long" })} a las ${u.hora(ev.fecha)} h`;
    const saludo = `Hola ${x.pila}`.trim() + ".";
    const texto = recordatorio
      ? `${saludo}\n\nTe recordamos que estás inscripto/a en la capacitación *${ev.titulo}*, el ${cuando} (virtual, por Google Meet).${ev.meet ? `\n\nLink de acceso: ${ev.meet}` : `\n\nDatos del curso: ${linkCurso(ev)}`}`
      : `${saludo}\n\nTe invitamos a la capacitación *${ev.titulo}*, el ${cuando} (virtual, por Google Meet).\n\nInscribite acá: ${linkCurso(ev)}`;
    return `<a class="btn sm wa" href="https://wa.me/${u.whatsapp(x.telefono)}?text=${encodeURIComponent(texto)}" target="_blank" rel="noopener">${recordatorio ? "Enviar recordatorio" : "Invitar por WhatsApp"}</a>`;
  };
  const datosInscripto = (i) => {
    const p = perfiles.find(x => x.id === i.user_id) || {};
    return { pila: p.nombre || "", nombre: [p.nombre, p.apellido].filter(Boolean).join(" ") || "(sin nombre)", matricula: p.matricula || "", partido: p.partido || "", email: p.email || "", telefono: i.telefono || p.telefono || "", comentario: i.comentario || "", creado: i.creado };
  };
  function vistaInscriptos(ev) {
    const lista = inscripciones.filter(i => i.evento_id === ev.id).map(datosInscripto);
    const futuro = new Date(ev.fecha) > new Date();
    const anotados = new Set(inscripciones.filter(i => i.evento_id === ev.id).map(i => i.user_id));
    const faltan = futuro ? perfiles.filter(p => p.estado === "aprobado" && !anotados.has(p.id))
      .map(p => ({ ...datosInscripto({ user_id: p.id }) })).sort((a, b) => a.nombre.localeCompare(b.nombre, "es")) : [];
    body.innerHTML = `
      <div class="toolbar"><button class="btn sm ghost" data-acc="volver">← Capacitaciones</button>${lista.length ? `<button class="btn sm" data-acc="csv" data-id="${ev.id}">Descargar planilla</button>` : ""}</div>
      <h2 class="insc-titulo">${u.esc(ev.titulo)} · ${lista.length} inscripto${lista.length === 1 ? "" : "s"}</h2>
      <div class="panel"><ul class="list adm-list">${lista.map(x => `<li class="adm-row"><div class="adm-main">
        <div class="t">${u.esc(x.nombre)}</div>
        <div class="s">${[x.matricula ? "Matrícula " + x.matricula : "", x.partido, x.email, x.telefono, "se anotó el " + u.fecha(x.creado, { day: "numeric", month: "short" })].filter(Boolean).map(u.esc).join(" · ")}</div>
        ${x.comentario ? `<p class="adm-msg">${u.esc(x.comentario)}</p>` : ""}</div><div class="adm-acc">${futuro ? waCurso(ev, x, true) : whatsapp(x.telefono)}</div></li>`).join("") || '<li class="empty">Todavía no se anotó nadie.</li>'}</ul></div>
      ${faltan.length ? `<h2 class="insc-titulo insc-faltan">Todavía no se anotaron · ${faltan.length}</h2>
      <div class="panel"><ul class="list adm-list">${faltan.map(x => `<li class="adm-row"><div class="adm-main">
        <div class="t">${u.esc(x.nombre)}</div>
        <div class="s">${[x.matricula ? "Matrícula " + x.matricula : "", x.partido, x.telefono].filter(Boolean).map(u.esc).join(" · ")}</div></div>
        <div class="adm-acc">${waCurso(ev, x, false)}</div></li>`).join("")}</ul></div>` : ""}`;
  }
  function descargarCSV(ev) {
    const filasCsv = [["Nombre", "Matrícula", "Partido", "Email", "Celular", "Comentario", "Fecha de inscripción"],
      ...inscripciones.filter(i => i.evento_id === ev.id).map(datosInscripto).map(x => [x.nombre, x.matricula, x.partido, x.email, x.telefono, x.comentario, u.fecha(x.creado)])];
    bajarCSV(`inscriptos-curso-${ev.id}.csv`, filasCsv);
  }

  // Contactos = registrados en el sitio (automáticos) + los cargados a mano: lo mismo que alimenta la agenda
  const filtroC = { texto: "", tipo: "todos", partido: "" };
  const sinAcentos = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const nom = (p) => [p.nombre, p.apellido].filter(Boolean).join(" ") || "(sin nombre)";
  const whatsapp = (tel) => tel ? `<a class="btn sm wa" href="https://wa.me/${u.whatsapp(tel)}" target="_blank" rel="noopener">Contactar por WhatsApp</a>` : "";
  let items = [], listaC = [];
  /* ---------- Responder mensajes desde el sitio ---------- */
  // Vista previa del email (la función responder-mensaje arma el mismo diseño al enviarlo)
  function mailRespuesta(m, texto) {
    const F = "font-family:Helvetica,Arial,sans-serif;";
    const parrafos = texto.trim().split(/\n\s*\n/).map(p => `<p style="margin:0 0 16px;${F}font-size:16px;line-height:1.6;color:#33415c;">${u.esc(p).replace(/\n/g, "<br>")}</p>`).join("");
    const original = m.mensaje ? `<tr><td style="padding:0 36px 28px;">
        <p style="margin:0 0 8px;${F}font-size:12px;letter-spacing:1px;text-transform:uppercase;color:#8a96a8;">Tu mensaje del ${u.fecha(m.creado, { day: "numeric", month: "long", year: "numeric" })}</p>
        <div style="border-left:3px solid #c9a66b;padding:10px 14px;background:#fbfbf9;${F}font-size:14px;line-height:1.6;color:#5c6b80;">${u.esc(m.mensaje).replace(/\n/g, "<br>")}</div>
      </td></tr>` : "";
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f5f1;">
  <tr><td align="center" style="padding:32px 16px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e3e6ea;border-radius:14px;overflow:hidden;">
      <tr><td bgcolor="#0d1b2a" style="background-color:#0d1b2a;padding:28px 36px 26px;">
        <p style="margin:0;font-family:Georgia,'Times New Roman',serif;font-size:24px;font-weight:bold;line-height:1.1;color:#ffffff;">corredorespublicos</p>
        <p style="margin:6px 0 0;${F}font-size:11px;letter-spacing:3px;text-transform:uppercase;color:#c9a66b;">Un espacio entre colegas</p>
      </td></tr>
      <tr><td style="padding:36px 36px 12px;">
        <div style="${F}font-size:11px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:#c9a66b;margin-bottom:12px;">Consultas y propuestas</div>
        <h1 style="margin:0 0 18px;font-family:Georgia,'Times New Roman',serif;font-size:28px;font-weight:normal;line-height:1.2;color:#0d1b2a;">Respuesta a tu mensaje</h1>
        ${parrafos}
      </td></tr>
      ${original}
      <tr><td style="padding:20px 36px;background:#fbfbf9;border-top:1px solid #e3e6ea;">
        <p style="margin:0;${F}font-size:13px;line-height:1.5;color:#5c6b80;">Si quer&eacute;s seguir la conversaci&oacute;n, respond&eacute; este correo.</p>
      </td></tr>
    </table>
    <p style="max-width:560px;margin:18px auto 0;${F}font-size:11px;line-height:1.5;color:#8a96a8;text-align:center;">
      corredorespublicos, un espacio de martilleros para colegas de la jurisdicci&oacute;n Z&aacute;rate&ndash;Campana.<br>
      No es el sitio oficial del Colegio de Martilleros y Corredores P&uacute;blicos. &middot; <a href="${SITIO}" style="color:#8a96a8;">Ir al sitio</a>
    </p>
  </td></tr>
</table>`;
  }
  function responder(m) {
    const pila = (m.nombre || "").trim().split(/\s+/)[0] || "";
    abrirForm(`Responder a ${m.nombre || m.email}`, [
      { k: "texto", label: "Tu respuesta", tipo: "area", rows: 9, req: true, def: `Hola ${pila}:\n\n`,
        hint: `Se envía a ${u.esc(m.email)} desde hola@corredorespublicos.com.ar, con el diseño del sitio y tu mensaje original citado. <a href="#" id="respVista">Ver cómo queda</a>` }
    ], null, async ({ texto }) => {
      if (texto.trim().length > 5000) return "La respuesta es demasiado larga (máximo 5000 caracteres).";
      const { data, error } = await A.responderMensaje(m.id, texto);
      if (error) return error.message;
      toast(`Respuesta enviada a ${data?.para || m.email}.`);
      await contadores(); vistaMensajes();
    }, "Enviar respuesta");
    $("#respVista").onclick = (e) => {
      e.preventDefault();
      const w = window.open("", "_blank"); if (!w) return toast("Tu navegador bloqueó la ventana de vista previa.", "error");
      w.document.write(`<!doctype html><meta charset="utf-8"><title>Vista previa de la respuesta</title><body style="margin:0">${mailRespuesta(m, $("#f_texto").value)}</body>`); w.document.close();
    };
  }

  // Exporta lo que se está viendo (con la búsqueda y los filtros aplicados)
  function exportarContactos() {
    bajarCSV(`contactos-${hoy()}.csv`, [["Nombre", "Origen", "Teléfono", "Email", "Matrícula", "Partido", "Etiqueta", "Notas"], ...listaC.map(x => x.fila)]);
    toast(`Se exportaron ${listaC.length} contactos.`);
  }

  async function vistaContactos() {
    const T = TABLAS.contactos;
    body.innerHTML = '<div class="panel empty">Cargando…</div>';
    const { data } = await A.todas("contactos", T.orden, T.asc);
    filas = data;
    items = [
      ...perfiles.filter(p => p.estado !== "rechazado").map(p => ({
        orden: nom(p), tipo: "registrado", oculto: !!p.oculto_agenda, partido: p.partido || "",
        fila: [nom(p), p.estado === "pendiente" ? "Pendiente de verificación" : p.oculto_agenda ? "Registrado (fuera de la agenda)" : "Registrado", p.telefono, p.email, p.matricula, p.partido, "", ""],
        texto: sinAcentos([nom(p), p.telefono, p.email, p.matricula, p.partido].join(" ")),
        html: `<li class="adm-row"><div class="adm-main">
          <div class="t">${u.esc(nom(p))} <span class="tag sand">${p.estado === "pendiente" ? "Pendiente de verificación" : "Registrado"}</span>${p.oculto_agenda ? ' <span class="tag warn">Fuera de la agenda</span>' : ""}</div>
          <div class="s">${[p.telefono, p.email, p.matricula ? "Matrícula " + p.matricula : "", p.partido].filter(Boolean).map(u.esc).join(" · ")}</div></div>
          <div class="adm-acc">${whatsapp(p.telefono)}${p.oculto_agenda
            ? `<button class="btn sm ghost" data-acc="mostrar" data-id="${p.id}">Volver a la agenda</button>`
            : `<button class="btn sm ghost danger" data-acc="ocultar" data-id="${p.id}">Eliminar</button>`}</div></li>` })),
      ...filas.map(f => ({
        orden: f.nombre, tipo: "manual", oculto: false, partido: "",
        fila: [f.nombre, "Agregado a mano", f.telefono, f.email, "", "", f.etiqueta, f.notas],
        texto: sinAcentos([f.nombre, f.telefono, f.email, f.etiqueta, f.notas].join(" ")),
        html: `<li class="adm-row"><div class="adm-main">${T.fila(f)}</div>
          <div class="adm-acc">${whatsapp(f.telefono)}<button class="btn sm ghost" data-acc="editar" data-id="${f.id}">Editar</button><button class="btn sm ghost danger" data-acc="borrar" data-id="${f.id}">Eliminar</button></div></li>` }))
    ].sort((a, b) => a.orden.localeCompare(b.orden, "es"));
    const partidos = [...new Set(items.map(x => x.partido).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
    if (!partidos.includes(filtroC.partido)) filtroC.partido = "";
    body.innerHTML = `
      <div class="toolbar"><button class="btn sm" data-acc="nuevo">+ ${T.nuevo}</button><button class="btn sm ghost" type="button" id="conExportar"><svg><use href="#i-download"/></svg><span></span></button></div>
      <div class="toolbar"><input class="input" id="conBuscar" type="search" placeholder="Buscar por nombre, teléfono, email o matrícula" aria-label="Buscar contacto" value="${u.esc(filtroC.texto)}">
        <select class="input con-partido" id="conPartido" aria-label="Filtrar por partido"><option value="">Todos los partidos</option>${partidos.map(x => `<option${x === filtroC.partido ? " selected" : ""}>${u.esc(x)}</option>`).join("")}</select></div>
      <div class="toolbar" id="conTipos"></div>
      <div class="panel"><ul class="list adm-list" id="conLista"></ul></div>
      <p class="note">Los registrados en el sitio aparecen solos. “Eliminar” los saca de la agenda, pero su cuenta sigue activa.</p>`;
    $("#conBuscar").oninput = (e) => { filtroC.texto = e.target.value; pintarContactos(); };
    $("#conPartido").onchange = (e) => { filtroC.partido = e.target.value; pintarContactos(); };
    $("#conExportar").onclick = exportarContactos;
    pintarContactos();
  }

  function pintarContactos() {
    const grupos = { todos: ["Todos", () => true], registrado: ["Registrados", x => x.tipo === "registrado"], manual: ["Agregados a mano", x => x.tipo === "manual"], oculto: ["Fuera de la agenda", x => x.oculto] };
    const q = sinAcentos(filtroC.texto.trim());
    const base = items.filter(x => (!q || x.texto.includes(q)) && (!filtroC.partido || x.partido === filtroC.partido));
    $("#conTipos").innerHTML = Object.entries(grupos).map(([k, [l, f]]) => `<button class="chip" data-tipo="${k}" aria-pressed="${filtroC.tipo === k}">${l} <span class="muted">${base.filter(f).length}</span></button>`).join("");
    const lista = base.filter(grupos[filtroC.tipo][1]);
    listaC = lista;
    const bx = $("#conExportar"); if (bx) { bx.querySelector("span").textContent = `Exportar (${lista.length})`; bx.disabled = !lista.length; }
    $("#conLista").innerHTML = lista.map(x => x.html).join("") || `<li class="empty">${items.length ? "No hay coincidencias." : "Todavía no hay contactos."}</li>`;
  }

  // Mensajes: buscador (por nombre, email, matrícula, tipo, texto o respuesta) y exportación de todos a CSV
  let buscaMsg = "";
  function vistaMensajes() {
    body.innerHTML = `
      <div class="toolbar"><input class="input" id="msgBuscar" type="search" placeholder="Buscar por nombre, email, matrícula o texto" aria-label="Buscar mensajes" value="${u.esc(buscaMsg)}">
        <button class="btn sm ghost" type="button" id="msgExportar"><svg><use href="#i-download"/></svg>Exportar todo (${mensajes.length})</button></div>
      <p class="note" id="msgCuenta"></p>
      <div class="panel"><ul class="list adm-list" id="msgLista"></ul></div>`;
    $("#msgBuscar").oninput = (e) => { buscaMsg = e.target.value; pintarMensajes(); };
    $("#msgExportar").onclick = exportarMensajes;
    $("#msgExportar").disabled = !mensajes.length;
    pintarMensajes();
  }
  function pintarMensajes() {
    const q = sinAcentos(buscaMsg.trim());
    const lista = q ? mensajes.filter(m => sinAcentos([m.nombre, m.email, m.matricula, m.tipo, m.mensaje, m.respuesta, m.respondido_por].join(" ")).includes(q)) : mensajes;
    $("#msgCuenta").textContent = q ? `${lista.length} de ${mensajes.length} mensajes` : "";
    $("#msgLista").innerHTML = lista.map(m => `
      <li class="adm-row ${m.leido ? "" : "nuevo"}">
        <div class="adm-main">
          <div class="t">${u.esc(m.nombre || "Sin nombre")} ${m.leido ? "" : '<span class="tag warn">Nuevo</span>'} <span class="tag sand">${u.esc(m.tipo || "Contacto web")}</span></div>
          <div class="s">${u.esc(m.email || "")}${m.matricula ? " · Matrícula " + u.esc(m.matricula) : ""} · ${u.fecha(m.creado, { day: "numeric", month: "short", year: "numeric" })} ${u.hora(m.creado)} h</div>
          <p class="adm-msg">${u.esc(m.mensaje).replace(/\n/g, "<br>")}</p>
          ${m.respondido ? `<p class="adm-msg adm-resp"><b>Respondido${m.respondido_por ? " por " + u.esc(m.respondido_por) : ""} el ${u.fecha(m.respondido, { day: "numeric", month: "short" })} ${u.hora(m.respondido)} h:</b><br>${u.esc(m.respuesta || "").replace(/\n/g, "<br>")}</p>` : ""}
        </div>
        <div class="adm-acc">
          ${m.email ? `<button class="btn sm" data-acc="responder" data-id="${m.id}"><svg><use href="#i-mail"/></svg>${m.respondido ? "Responder de nuevo" : "Responder"}</button>` : ""}
          <button class="btn sm ghost" data-acc="${m.leido ? "noleido" : "leido"}" data-id="${m.id}">${m.leido ? "Marcar no leído" : "Marcar leído"}</button>
          ${soloMensajes ? "" : `<button class="btn sm ghost danger" data-acc="borrarmsg" data-id="${m.id}">Borrar</button>`}
        </div>
      </li>`).join("") || `<li class="empty">${mensajes.length ? "No hay mensajes que coincidan con la búsqueda." : "No hay mensajes."}</li>`;
  }
  // Exporta todos los mensajes (sin importar la búsqueda), del más nuevo al más viejo
  function exportarMensajes() {
    const f = (d) => d ? `${u.fecha(d, { day: "2-digit", month: "2-digit", year: "numeric" })} ${u.hora(d)}` : "";
    bajarCSV(`mensajes-${hoy()}.csv`, [["Fecha", "Tipo", "Nombre", "Email", "Matrícula", "Mensaje", "Leído", "Respondido el", "Respondido por", "Respuesta"],
      ...mensajes.map(m => [f(m.creado), m.tipo || "Contacto web", m.nombre, m.email, m.matricula, m.mensaje, m.leido ? "Sí" : "No", f(m.respondido), m.respondido_por, m.respuesta])]);
    toast(`Se exportaron ${mensajes.length} mensajes.`);
  }

  async function mostrar() {
    document.querySelectorAll("#admTabs [data-tab]").forEach(b => b.setAttribute("aria-pressed", b.dataset.tab === tab));
    if (tab === "colegiados") vistaColegiados();
    else if (tab === "mensajes") vistaMensajes();
    else if (tab === "contactos") await vistaContactos();
    else await vistaTabla(tab);
  }

  /* ---------- Acciones ---------- */
  $("#admTabs").addEventListener("click", (e) => { const b = e.target.closest("[data-tab]"); if (b) { tab = b.dataset.tab; mostrar(); } });

  body.addEventListener("click", async (e) => {
    const fb = e.target.closest("[data-filtro]");
    if (fb) { filtro = fb.dataset.filtro; return vistaColegiados(); }
    const ft = e.target.closest("[data-tipo]");
    if (ft) { filtroC.tipo = ft.dataset.tipo; return pintarContactos(); }
    const b = e.target.closest("[data-acc]"); if (!b) return;
    const acc = b.dataset.acc, id = b.dataset.id;

    // Colegiados
    const p = perfiles.find(x => x.id === id);
    const nombreP = p ? [p.nombre, p.apellido].filter(Boolean).join(" ") : "";
    const cambiosPerfil = {
      aprobar: [{ estado: "aprobado" }, `${nombreP} aprobado/a. Le llega solo un email avisándole que ya puede ingresar.`],
      rechazar: [{ estado: "rechazado" }, `${nombreP} rechazado/a.`],
      mostrar: [{ oculto_agenda: false }, `${nombreP} volvió a la agenda.`],
      ocultar: [{ oculto_agenda: true }, `${nombreP} salió de la agenda.`],
      suspender: [{ estado: "rechazado", ver_agenda: false }, `Se quitó el acceso a ${nombreP}.`]
    };
    if (acc === "editarperfil") {
      return abrirForm("Editar datos del matriculado/a", [
        { k: "nombre", label: "Nombre", req: true },
        { k: "apellido", label: "Apellido", req: true },
        { k: "matricula", label: "Matrícula", req: true },
        { k: "partido", label: "Partido", opciones: cfg.partidos },
        { k: "telefono", label: "Celular", tipo: "tel" }
      ], p, async ({ id: pid, ...datos }) => {
        const { error } = await A.setPerfil(pid, datos);
        if (error) return "No se pudo guardar: " + error.message;
        toast("Datos guardados."); await contadores(); await mostrar(); refrescar();
      });
    }
    if (acc === "eliminarcuenta") {
      if (!p) return;
      if (!confirm(`¿Eliminar definitivamente la cuenta de ${nombreP || "esta persona"} (${p.email || "sin email"})?\n\nSe borran su acceso, sus datos y sus inscripciones a cursos. No se puede deshacer.\n\nSi sólo querés que no pueda entrar, usá “Quitar acceso”.`)) return;
      b.disabled = true;
      const { error } = await A.eliminarUsuario(id);
      if (error) { b.disabled = false; return toast("No se pudo eliminar: " + error.message, "error"); }
      toast(`Se eliminó la cuenta de ${nombreP || p.email}.`);
      await contadores(); vistaColegiados(); return refrescar();
    }
    if (acc === "avisar") {
      if (!p) return;
      if (p.acceso_avisado && !confirm(`A ${nombreP} ya se le avisó el ${u.fecha(p.acceso_avisado, { day: "numeric", month: "long" })}. ¿Mandar el aviso de nuevo?`)) return;
      b.disabled = true;
      const { data, error } = await A.avisarAcceso(id);
      b.disabled = false;
      if (error) return toast(error.message, "error");
      toast(`Aviso enviado a ${data?.para || nombreP}.`);
      await contadores(); return vistaColegiados();
    }
    if (cambiosPerfil[acc]) {
      if (acc === "ocultar" && !confirm(`¿Eliminar a ${nombreP} de la agenda? Su cuenta sigue activa.`)) return;
      if ((acc === "rechazar" || acc === "suspender") && !confirm(`¿${acc === "rechazar" ? "Rechazar" : "Quitar el acceso a"} ${nombreP}?`)) return;
      b.disabled = true;
      const { error } = await A.setPerfil(id, cambiosPerfil[acc][0]);
      if (fallo(error)) { b.disabled = false; return; }
      toast(cambiosPerfil[acc][1]);
      if (acc === "mostrar" || acc === "ocultar" || acc === "aprobar") refrescar();
      await contadores(); if (acc === "aprobar") filtro = "aprobado"; return mostrar();
    }

    // Mensajes
    if (acc === "responder") { const m = mensajes.find(x => String(x.id) === id); if (m) responder(m); return; }
    if (acc === "leido" || acc === "noleido") {
      const { error } = await A.guardar("mensajes", { id: Number(id), leido: acc !== "noleido" });
      if (fallo(error)) return;
      await contadores(); return vistaMensajes();
    }
    if (acc === "borrarmsg") {
      if (!confirm("¿Borrar este mensaje? No se puede deshacer.")) return;
      if (fallo((await A.borrar("mensajes", Number(id))).error)) return;
      toast("Mensaje borrado."); await contadores(); return vistaMensajes();
    }

    // Capacitaciones: inscriptos, envío por email y link
    if (tab === "eventos") {
      if (acc === "volver") return mostrar();
      const ev = filas.find(f => String(f.id) === id);
      if (acc === "inscriptos") return vistaInscriptos(ev);
      if (acc === "csv") return descargarCSV(ev);
      if (acc === "copiar") {
        const link = linkCurso(ev);
        try { await navigator.clipboard.writeText(link); toast("Link copiado."); } catch (x) { prompt("Copiá el link:", link); }
        return;
      }
      if (acc === "prueba" || acc === "enviar") {
        const prueba = acc === "prueba", n = perfiles.filter(p => p.estado === "aprobado" && p.email).length;
        if (!prueba && !confirm(`¿Enviar “${ev.titulo}” por email a los ${n} colegas aprobados?${ev.enviado ? "\n\nOjo: este curso ya se envió antes." : ""}`)) return;
        b.disabled = true;
        const { data, error } = await A.enviarCurso(ev.id, prueba);
        b.disabled = false;
        if (error) return toast(error.message, "error");
        toast(prueba ? "Te mandamos la prueba a tu email." : `Enviado a ${data.enviados} colegas.`);
        if (!prueba) await mostrar();
        return;
      }
    }

    // Contenido (eventos / contactos)
    const T = TABLAS[tab]; if (!T) return;
    if (acc === "nuevo" || acc === "editar") {
      const fila = acc === "editar" ? filas.find(f => String(f.id) === id) : null;
      return abrirForm(fila ? "Editar" : T.nuevo, T.campos, fila, async (datos) => {
        if (tab === "eventos") datos.modalidad = "Virtual";
        const { error } = await (tab === "eventos" ? A.guardarCurso(datos) : A.guardar(tab, datos));
        if (error) return "No se pudo guardar: " + error.message;
        toast("Guardado."); await mostrar(); refrescar();
      });
    }
    if (acc === "borrar") {
      const fila = filas.find(f => String(f.id) === id);
      if (!confirm(`¿Borrar “${fila?.titulo || fila?.nombre}”? No se puede deshacer.`)) return;
      if (fallo((await A.borrar(tab, Number(id))).error)) return;
      toast("Borrado."); await mostrar(); refrescar();
    }
  });

  /* ---------- Perfil: Matriculado/a o Colaborador (el administrador es único y no se asigna) ---------- */
  body.addEventListener("change", async (e) => {
    const sel = e.target.closest("[data-perfil]"); if (!sel) return;
    const p = perfiles.find(x => x.id === sel.dataset.perfil); if (!p) return;
    const nombre = [p.nombre, p.apellido].filter(Boolean).join(" "), colab = sel.value === "colaborador";
    if (colab && !confirm(`¿Asignar el perfil Colaborador a ${nombre}? Va a ver teléfonos y emails de la agenda y va a poder aprobar o rechazar registros nuevos.`)) { sel.value = "colegiado"; return; }
    sel.disabled = true;
    const { error } = await A.setPerfil(p.id, { ver_agenda: colab });
    if (fallo(error)) { sel.disabled = false; sel.value = colab ? "colegiado" : "colaborador"; return; }
    toast(`${nombre} ahora es ${colab ? "Colaborador" : "Matriculado/a"}.`);
    await contadores(); vistaColegiados();
  });

  // Al entrar: pendientes si los hay; si no, la lista completa (para no mostrar una lista vacía)
  // Para que Administración se actualice cuando se elimina algo desde la agenda
  const recargar = async () => { await contadores(); await mostrar(); };

  contadores().then(() => { if (!perfiles.some(x => x.estado === "pendiente")) filtro = "todos"; return mostrar(); });
  recargar.contadores = contadores; // para actualizar los avisos sin redibujar la pantalla
  return recargar;
};
