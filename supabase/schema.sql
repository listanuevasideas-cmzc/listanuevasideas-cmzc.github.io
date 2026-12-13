-- ============================================================
-- Nuevas Ideas · Espacio Colegiados — base de datos (Supabase)
-- Aplicado al proyecto "nuevas-ideas-colegiados" de la organización
-- listanuevasideas (ref ogacrfypfaeqfzwcbbyb) el 04/12/2026.
-- Sirve como referencia o para recrear la base desde cero (SQL Editor → Run).
-- ============================================================

-- ---------- Perfiles de colegiados ----------
create table if not exists public.perfiles (
  id          uuid primary key references auth.users on delete cascade,
  nombre      text not null default '',
  apellido    text not null default '',
  matricula   text not null default '',
  partido     text,
  telefono    text,
  estado      text not null default 'pendiente' check (estado in ('pendiente','aprobado','rechazado')),
  rol         text not null default 'colegiado' check (rol in ('colegiado','admin')),
  creado      timestamptz not null default now()
);

-- Crea el perfil automáticamente al registrarse (con los datos del formulario)
create or replace function public.crear_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.perfiles (id, nombre, apellido, matricula, partido, telefono)
  values (new.id,
          coalesce(new.raw_user_meta_data->>'nombre',''),
          coalesce(new.raw_user_meta_data->>'apellido',''),
          coalesce(new.raw_user_meta_data->>'matricula',''),
          new.raw_user_meta_data->>'partido',
          new.raw_user_meta_data->>'telefono');
  return new;
end $$;
revoke execute on function public.crear_perfil() from public, anon, authenticated;
drop trigger if exists al_registrarse on auth.users;
create trigger al_registrarse after insert on auth.users
  for each row execute function public.crear_perfil();

-- Helpers para las políticas (en un esquema que la API no expone)
create schema if not exists privado;
grant usage on schema privado to authenticated;
create or replace function privado.es_aprobado() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfiles where id = auth.uid() and estado = 'aprobado');
$$;
create or replace function privado.es_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfiles where id = auth.uid() and rol = 'admin' and estado = 'aprobado');
$$;
revoke execute on function privado.es_aprobado() from public, anon;
revoke execute on function privado.es_admin() from public, anon;
grant execute on function privado.es_aprobado() to authenticated;
grant execute on function privado.es_admin() to authenticated;

alter table public.perfiles enable row level security;
create policy "ver mi perfil" on public.perfiles for select to authenticated
  using (id = (select auth.uid()) or privado.es_admin());
create policy "editar mi perfil" on public.perfiles for update to authenticated
  using (id = (select auth.uid()) or privado.es_admin());
-- El colegiado sólo puede cambiar partido y teléfono (no su estado ni su rol)
revoke update on public.perfiles from authenticated, anon;
grant update (partido, telefono) on public.perfiles to authenticated;

-- ---------- Novedades ----------
create table if not exists public.novedades (
  id         bigint generated always as identity primary key,
  fecha      date not null default current_date,
  categoria  text not null default 'Consejo Directivo',
  titulo     text not null,
  resumen    text,
  cuerpo     text,
  publico    boolean not null default false   -- true = se ve también en la página pública
);
alter table public.novedades enable row level security;
create policy "novedades publicas" on public.novedades for select to anon using (publico);
create policy "novedades colegiados" on public.novedades for select to authenticated
  using (publico or privado.es_aprobado());

-- ---------- Modelos de documentos ----------
create table if not exists public.documentos (
  id           bigint generated always as identity primary key,
  categoria    text not null,
  titulo       text not null,
  formato      text default 'DOCX',
  url          text,          -- link de descarga (Supabase Storage o Drive)
  actualizado  date not null default current_date
);
alter table public.documentos enable row level security;
create policy "leer documentos" on public.documentos for select to authenticated using (privado.es_aprobado());

-- ---------- Capacitaciones ----------
create table if not exists public.eventos (
  id           bigint generated always as identity primary key,
  fecha        timestamptz not null,
  titulo       text not null,
  modalidad    text default 'Virtual',
  costo        text default 'Sin costo',
  inscripcion  text            -- link de inscripción (opcional)
);
alter table public.eventos enable row level security;
create policy "leer eventos" on public.eventos for select to authenticated using (privado.es_aprobado());

-- ---------- Mensajes (contacto público + consultas del panel) ----------
create table if not exists public.mensajes (
  id         bigint generated always as identity primary key,
  creado     timestamptz not null default now(),
  tipo       text default 'Contacto web',
  nombre     text check (char_length(nombre) <= 200),
  email      text check (char_length(email) <= 200),
  matricula  text check (char_length(matricula) <= 50),
  mensaje    text not null check (char_length(mensaje) between 1 and 5000),
  leido      boolean not null default false
);
alter table public.mensajes enable row level security;
create policy "enviar mensaje" on public.mensajes for insert to anon, authenticated with check (leido = false);
create policy "admin lee mensajes" on public.mensajes for select to authenticated using (privado.es_admin());

-- ---------- Contenido inicial ----------
-- La tabla documentos ya no se usa: el panel trae los generadores de documentos/.

-- Los consejeros gestionan el contenido desde Supabase → Table Editor.

-- ============================================================
-- Administración (04/12/2026)
-- ============================================================

-- Email visible para los administradores (se completa al registrarse)
alter table public.perfiles add column if not exists email text;
-- (crear_perfil() también guarda new.email en la columna email)

-- Los admins pueden cambiar estado y rol; un trigger impide que lo haga cualquier otro
grant update (estado, rol) on public.perfiles to authenticated;
create or replace function privado.proteger_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Cambios hechos desde el panel de Supabase o con la clave de servicio: permitidos
  if coalesce(auth.jwt()->>'role', '') in ('', 'service_role') then
    return new;
  end if;
  if (new.estado is distinct from old.estado or new.rol is distinct from old.rol) then
    if not privado.es_admin() then
      raise exception 'Sólo un administrador puede cambiar el estado o el rol';
    end if;
    if old.id = auth.uid() and new.rol <> 'admin' then
      raise exception 'No podés quitarte a vos mismo el rol de administrador';
    end if;
  end if;
  return new;
end $$;
create trigger proteger_perfil before update on public.perfiles
  for each row execute function privado.proteger_perfil();

-- Contenido: los admins crean, editan y borran (una política por acción)
-- novedades, documentos, eventos:
--   "admin crea X"  for insert with check (privado.es_admin())
--   "admin edita X" for update using/with check (privado.es_admin())
--   "admin borra X" for delete using (privado.es_admin())

-- Mensajes: los admins marcan leídos y borran
create policy "admin actualiza mensajes" on public.mensajes for update to authenticated
  using (privado.es_admin()) with check (privado.es_admin());
create policy "admin borra mensajes" on public.mensajes for delete to authenticated
  using (privado.es_admin());

-- ============================================================
-- Aviso por email de cada mensaje (función aviso-mensaje)
-- ============================================================
create extension if not exists pg_net;
alter table public.mensajes add column if not exists avisado boolean not null default false;
create or replace function privado.avisar_mensaje() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform net.http_post(
    url := 'https://ogacrfypfaeqfzwcbbyb.supabase.co/functions/v1/aviso-mensaje',
    body := jsonb_build_object('id', new.id));
  return new;
exception when others then
  return new; -- un problema con el aviso nunca debe impedir guardar el mensaje
end $$;
drop trigger if exists avisar_mensaje on public.mensajes;
create trigger avisar_mensaje after insert on public.mensajes for each row execute function privado.avisar_mensaje();

-- ============================================================
-- Agenda de contactos y administrador único
-- (reemplazar EMAIL_DEL_ADMIN al recrear la base)
-- ============================================================
alter table public.perfiles add column if not exists ver_agenda boolean not null default false;
grant update (ver_agenda) on public.perfiles to authenticated;
-- privado.proteger_perfil también protege ver_agenda (ver migración agenda_contactos_y_admin_unico)

create or replace function privado.admin_unico() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.rol = 'admin' and not exists (select 1 from auth.users where id = new.id and lower(email) = 'EMAIL_DEL_ADMIN') then
    raise exception 'El sitio tiene un único administrador';
  end if;
  return new;
end $$;
create trigger admin_unico before insert or update of rol on public.perfiles for each row execute function privado.admin_unico();

create or replace function privado.puede_agenda() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfiles where id = auth.uid() and estado = 'aprobado' and (rol = 'admin' or ver_agenda));
$$;
revoke execute on function privado.puede_agenda() from public, anon;
grant execute on function privado.puede_agenda() to authenticated;

create table if not exists public.contactos (
  id bigint generated always as identity primary key,
  nombre text not null, telefono text, email text, etiqueta text, notas text,
  creado timestamptz not null default now()
);
alter table public.contactos enable row level security;
revoke all on public.contactos from anon;
create policy "ver contactos" on public.contactos for select to authenticated using (privado.puede_agenda());
create policy "admin crea contactos" on public.contactos for insert to authenticated with check (privado.es_admin());
create policy "admin edita contactos" on public.contactos for update to authenticated using (privado.es_admin()) with check (privado.es_admin());
create policy "admin borra contactos" on public.contactos for delete to authenticated using (privado.es_admin());

create or replace function public.agenda()
returns table (origen text, id bigint, nombre text, telefono text, email text, matricula text, partido text, etiqueta text, notas text)
language sql stable security definer set search_path = public as $$
  select * from (
    select 'registrado'::text, null::bigint, trim(p.nombre || ' ' || p.apellido), p.telefono, p.email, p.matricula, p.partido,
           case when p.estado = 'pendiente' then 'Pendiente de verificación' else 'Matriculado/a' end, null::text
      from perfiles p where p.estado <> 'rechazado' and privado.puede_agenda()
    union all
    select 'manual'::text, c.id, c.nombre, c.telefono, c.email, null, null, c.etiqueta, c.notas
      from contactos c where privado.puede_agenda()
  ) a (origen, id, nombre, telefono, email, matricula, partido, etiqueta, notas)
  order by lower(a.nombre);
$$;
revoke execute on function public.agenda() from public, anon;
grant execute on function public.agenda() to authenticated;

-- Colaborador: aprueba o rechaza registros pendientes (migración colaborador_aprueba_registros):
-- funciones public.solicitudes_pendientes() y public.resolver_solicitud(uuid, boolean),
-- privado.es_colaborador() y la excepción correspondiente en privado.proteger_perfil().
-- Quitar de la agenda (migración quitar_contactos_de_agenda): perfiles.oculto_agenda, solo administrador; agenda() devuelve perfil_id.

-- Cursos con inscripción (migración cursos_inscripciones):
--   eventos.encabezado, eventos.imagen, eventos.enviado
--   tabla inscripciones (evento_id, user_id, telefono, comentario): sólo aprobados, a cursos futuros;
--   cada uno ve/cancela la suya, el administrador ve todas
--   bucket público "cursos" (imágenes; sube y borra sólo el administrador)
--   función enviar-curso: invitación por email a los aprobados (sólo administrador)
-- Editar datos (migración admin_edita_datos_colegiado): disparador privado.proteger_identidad;
--   nombre, apellido y matrícula sólo los cambia el administrador.
-- Vista previa al compartir (migración cursos_publicos_vista_previa): public.cursos_publicos(), ejecutable sin sesión,
--   devuelve id, título, fecha, modalidad e imagen. La usa scripts/vistas_cursos.py desde GitHub Actions.

-- Cursos virtuales (migraciones cursos_virtuales_meet y meet_solo_inscriptos): modalidad queda siempre "Virtual".
--   El link de Google Meet vive en public.eventos_meet (evento_id, meet), NO en eventos. La política de lectura deja
--   verlo sólo al administrador y a quien está inscripto en ese curso (privado.esta_inscripto); sólo el administrador
--   lo crea, edita o borra. Quien se desinscribe deja de verlo.

-- Aviso de acceso (migración perfiles_acceso_avisado): perfiles.acceso_avisado guarda cuándo la función avisar-acceso
--   mandó el email "Tu acceso ya está habilitado" (botón Avisar de Administración → Matriculados).
-- Aviso automático (migración aviso_automatico_al_aprobar): el disparador avisar_aprobado, al pasar estado a 'aprobado'
--   (lo apruebe el administrador o un colaborador), limpia acceso_avisado y llama a la función avisar-acceso por pg_net;
--   la función "reclama" el aviso para no mandarlo dos veces.

-- Respuestas desde el sitio (migración mensajes_respuesta): mensajes.respuesta y mensajes.respondido guardan la última
--   respuesta que envió la función responder-mensaje (desde hola@, con el diseño de los correos de acceso).

-- Colaborador y mensajes (migración colaborador_lee_y_responde_mensajes): políticas "colaborador lee mensajes" y
--   "colaborador actualiza mensajes" (privado.es_colaborador()); el disparador privado.proteger_mensaje deja que un no
--   administrador cambie sólo "leido". No puede borrar. mensajes.respondido_por guarda quién envió la última respuesta.

-- Aprobar confirma el email (migración aprobar_confirma_email): el disparador privado.confirmar_email_al_aprobar, al pasar
--   estado a 'aprobado', completa auth.users.email_confirmed_at si estaba vacío, así puede ingresar sin tocar el enlace.

-- Eliminar cuentas (migración admin_eliminar_usuario): public.eliminar_usuario(uuid), sólo administrador (no puede
--   borrarse a sí mismo ni a otro admin). Borra auth.users y en cascada el perfil y las inscripciones.
