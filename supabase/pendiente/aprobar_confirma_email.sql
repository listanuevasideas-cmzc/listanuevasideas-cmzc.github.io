-- Al aprobar a alguien (lo haga el administrador o un colaborador) su email queda confirmado,
-- para que pueda ingresar aunque no haya tocado el enlace del correo.
create or replace function privado.confirmar_email_al_aprobar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update auth.users set email_confirmed_at = now() where id = new.id and email_confirmed_at is null;
  return new;
end $$;
revoke execute on function privado.confirmar_email_al_aprobar() from public, anon, authenticated;

drop trigger if exists confirmar_email_al_aprobar on public.perfiles;
create trigger confirmar_email_al_aprobar after update of estado on public.perfiles
  for each row when (old.estado is distinct from 'aprobado' and new.estado = 'aprobado')
  execute function privado.confirmar_email_al_aprobar();

-- Quienes ya estaban aprobados sin confirmar
update auth.users u set email_confirmed_at = now()
  from public.perfiles p where p.id = u.id and p.estado = 'aprobado' and u.email_confirmed_at is null;

-- Verificación: debe devolver 0
select count(*) as aprobados_sin_confirmar from auth.users u join public.perfiles p on p.id = u.id
 where p.estado = 'aprobado' and u.email_confirmed_at is null;
