# corredorespublicos (antes “Colegio Activo” y “Nuevas Ideas · Espacio Colegiados”)

Desde el 06/12/2026 la marca es **corredorespublicos** (lema “Un espacio entre colegas”; antes “Colegio Activo”). La dirección es corredorespublicos.com.ar desde el 05/12/2026. El sitio es de un grupo de martilleros. El vínculo con la lista Nuevas Ideas es sólo sutil (“nuevas ideas” en la portada y el pie): no nombrarla de forma directa ni publicar fotos de sus integrantes. Dominio: corredorespublicos.com.ar (DNS en DonWeb). colegioactivo.com.ar ya no apunta al sitio.

Sitio nuevo para los colegas de la jurisdicción Zárate–Campana. Parte pública y área privada con registro.
El sitio viejo (Mobirise, de la campaña) sigue en la carpeta de arriba y no se tocó.

## Archivos

| Archivo | Qué es |
|---|---|
| `index.html` | Página pública: compromisos, herramientas, representantes, contacto |
| `acceso.html` | Ingreso y registro (nombre, matrícula, partido, email, contraseña) |
| `panel.html` | Área privada: reservas y contratos, calculadoras, capacitaciones, consultas, perfil |
| `documentos/` | Reserva, contrato de alquiler y boleto (sólo usuarios aprobados). Copia de "Reservas template" |
| `js/config.js` | **Lo único que hay que editar a mano**: claves de Supabase, contacto, representantes, equipo |
| `js/api.js` | Registro/login y lectura de datos (Supabase o modo demostración) |
| `supabase/schema.sql` | Tablas y permisos de la base de datos |

## Dónde vive

- **Base de datos y usuarios:** Supabase, proyecto `nuevas-ideas-colegiados` en la organización **listanuevasideas** (región São Paulo, plan gratuito).
  Panel: https://supabase.com/dashboard/project/ogacrfypfaeqfzwcbbyb
- **Hosting:** GitHub Pages, cuenta `listanuevasideas-cmzc`, repo `listanuevasideas-cmzc.github.io` → https://corredorespublicos.com.ar/
  Cada `git push` a `main` actualiza el sitio en 1–2 minutos.
- Si en `js/config.js` se borran las claves de Supabase, el sitio vuelve a "modo demostración" (todo local).

## Día a día: sección Administración del panel

Los administradores ven **Administración** al final del menú del panel. Desde ahí:

- **Matriculados**: aprobar o rechazar registros (verificar antes la matrícula en el padrón), “Avisar” manda un email
  para la persona, elegir el perfil (Matriculado/a o Colaborador), quitar el acceso.
- **Contactos**: cargar, editar y borrar contactos de la agenda. En la agenda, el botón “Eliminar” borra los manuales y saca a los registrados (su cuenta sigue). Los registrados aparecen solos.
- **Vista previa en WhatsApp**: GitHub arma sola una página por curso (`curso/`, proceso “Vistas previas de cursos” en la pestaña Actions), cada 15 minutos aprox. En la lista de cursos dice si ya está lista; mientras tanto el link muestra la vista genérica. El título, la fecha, la modalidad y la imagen de los cursos son públicos. Si el repositorio pasa 60 días sin cambios, GitHub pausa el proceso: se reactiva desde Actions.
- **Matriculados → Editar datos**: corrige nombre, apellido, matrícula, partido y celular (sólo el administrador puede cambiar nombre y matrícula; si es la propia cuenta, el nombre del menú se actualiza al recargar).
- **Capacitaciones**: título, fecha, hora, modalidad, costo, encabezado e imagen (opcional). Los usuarios aprobados se anotan desde el panel. En cada curso: **Inscriptos** (con planilla para descargar, recordatorio por WhatsApp a cada anotado e invitación a quienes todavía no se anotaron), **Enviarme una prueba**, **Enviar por email** (a todos los aprobados, con botón “Inscribirme”) y **Copiar link** (para WhatsApp).
- **Mensajes**: lo que llega del formulario de contacto y de “Consultas y propuestas”; responder, marcar leído, borrar.

Todo eso también se puede hacer desde Supabase → Table Editor (tablas `perfiles`, `eventos`, `mensajes`).

## Ideas para sumar al área privada

- Base de inquilinos con incumplimientos (antes, revisión legal por Ley 25.326 de datos personales).
- Red inmobiliaria / bolsa de propiedades compartidas entre colegas.
- Índices de actualización (ICL/IPC) cargados automáticamente.
- Trámites del Colegio en línea y estado de cuenta.

## Aviso de mensajes por email

Cada mensaje (formulario de contacto y "Consultas y propuestas") se reenvía por email con la función `aviso-mensaje`.
Necesita estos secretos en Supabase → Edge Functions → Secrets: `SMTP_HOST` (`c2541710.ferozo.com`), `SMTP_PORT` (`465`), `SMTP_USER` (`hola@corredorespublicos.com.ar`),
`SMTP_PASS` (contraseña de aplicación) y `AVISO_PARA` (quién recibe; varios separados por coma).

Perfiles: **Administrador** (uno solo, lo impone la base: maneja todo), **Colaborador** (además de lo de un matriculado/a, ve la agenda de contactos y aprueba o rechaza registros pendientes; en la base es `ver_agenda`) y **Matriculado/a**.

- **Cursos virtuales (06/12/2026):** todos son por Google Meet. Cada curso lleva su link de Meet (obligatorio al cargarlo; Administración → Capacitaciones → Editar). Sólo lo ven el administrador y los inscriptos de ese curso: la base (tabla `eventos_meet`) no se lo entrega a nadie más, ni siquiera consultándola directamente. Aparece en el detalle del curso y en el recordatorio por WhatsApp.
- **Exportar contactos:** Administración → Contactos → “Exportar (N)” baja un CSV con lo que se está viendo (respeta la búsqueda y los filtros).

- **Vocabulario (06/12/2026):** “colega” en los textos generales; “matriculado/a” donde importa la matrícula (registro, verificación, términos, Administración). En la base el rol interno sigue llamándose `colegiado` (no se ve en el sitio).
- Las consultas ya no incluyen denuncias por ejercicio ilegal: ese trámite es del Colegio, no del sitio.

- **Aviso al aprobar (06/12/2026):** cuando alguien pasa a aprobado (lo apruebe el administrador o un colaborador) recibe solo el email “Tu acceso ya está habilitado”, una única vez por aprobación. El botón **Avisar** queda para reenviarlo y envía desde hola@corredorespublicos.com.ar un email con el mismo estilo que el de confirmación (función `avisar-acceso`) y deja marcado “Avisado el …” en la lista; si ya se avisó, pide confirmar antes de reenviar.

- **Pedidos de aprobación (06/12/2026):** la lista de “Registros pendientes” del Colaborador y el aviso de pendientes del administrador se actualizan solos (cada minuto, al volver a la pestaña y al entrar a la sección); antes sólo se leían al abrir el panel.

- **Responder mensajes (07/12/2026):** Administración → Mensajes → Responder abre un cuadro para escribir; “Enviar respuesta” la manda desde hola@corredorespublicos.com.ar con el diseño del sitio y el mensaje original citado (función `responder-mensaje`). La respuesta queda guardada debajo del mensaje (“Respondido el …”). “Ver cómo queda” muestra la vista previa.

- **Colaborador y mensajes (07/12/2026):** el Colaborador tiene en su menú **Mensajes**: ve todos los mensajes, los marca leídos y los responde desde el sitio (salen desde hola@). No puede borrarlos. Debajo de cada respuesta figura quién la mandó.

- **Mensajes: buscar y exportar (07/12/2026):** arriba de la lista hay un buscador (nombre, email, matrícula, tipo, texto o respuesta, sin importar tildes) y “Exportar todo”, que baja un CSV con todos los mensajes y sus respuestas. Lo usan el administrador y los Colaboradores.

- **Aprobar confirma el email (13/12/2026):** al aprobar a alguien queda confirmado su email y puede entrar con su contraseña aunque no haya tocado el enlace. Por eso conviene verificar que el email sea de esa persona antes de aprobar.
- **“Me registré y no llegó el mail”:** si el email ya tenía cuenta, Supabase no envía nada (aunque la pantalla diga que sí): que use “Olvidé mi contraseña”.

- **Eliminar usuarios (13/12/2026):** Administración → Matriculados → **Eliminar** borra la cuenta por completo (acceso, datos e inscripciones), con confirmación; no se puede deshacer. “Quitar acceso” sigue siendo la opción reversible. El administrador no se puede eliminar.
