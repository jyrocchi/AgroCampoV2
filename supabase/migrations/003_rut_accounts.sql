-- Ejecutar una vez después de las migraciones 001 y 002.
begin;
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from profiles p where p.id=auth.uid() and p.role='admin'
    and not exists(select 1 from workers w where w.user_id=p.id and not w.active));
$$;

-- Escritura atómica de datos personales + rol, solo desde la Edge Function.
create function public.manage_account(p_actor uuid, p_id uuid, p_user uuid, p_rut text,
  p_name text, p_phone text, p_role text, p_active boolean)
returns void language plpgsql security definer set search_path = public as $$
declare existing workers%rowtype; old_role text; enabled_admins integer;
begin
  perform pg_advisory_xact_lock(782341);
  if not exists(select 1 from profiles p where p.id=p_actor and p.role='admin'
    and not exists(select 1 from workers w where w.user_id=p.id and not w.active))
    then raise exception 'Acceso reservado al administrador'; end if;
  if p_role is null or p_role not in ('admin','worker') then raise exception 'Rol no válido'; end if;
  if p_active is null or p_user is null then raise exception 'Cuenta no válida'; end if;
  select * into existing from workers where id=p_id for update;
  if existing.id is not null and (existing.user_id is distinct from p_user or existing.rut <> p_rut)
    then raise exception 'No se puede cambiar la identidad de una cuenta existente'; end if;
  select role into old_role from profiles where id=p_user;
  if existing.id is null and old_role is not null and (old_role <> 'admin' or p_role <> 'admin')
    then raise exception 'La cuenta ya tiene un perfil asociado'; end if;
  if p_user=p_actor and (not p_active or p_role <> 'admin')
    then raise exception 'No puedes eliminar ni quitar el rol a tu propia cuenta'; end if;
  if old_role='admin' and (not p_active or p_role <> 'admin') then
    select count(*) into enabled_admins from profiles p where p.role='admin'
      and not exists(select 1 from workers w where w.user_id=p.id and not w.active);
    if enabled_admins <= 1 then raise exception 'Debe quedar al menos un administrador activo'; end if;
  end if;
  insert into workers(id,user_id,rut,name,phone,active)
    values(p_id,p_user,p_rut,trim(p_name),trim(p_phone),p_active)
    on conflict(id) do update set name=excluded.name,phone=excluded.phone,active=excluded.active;
  insert into profiles(id,role) values(p_user,p_role)
    on conflict(id) do update set role=excluded.role;
end $$;
revoke all on function public.manage_account(uuid,uuid,uuid,text,text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.manage_account(uuid,uuid,uuid,text,text,text,text,boolean) to service_role;

-- Una cuenta administrativa nunca se trata como un trabajador al registrar labores.
create function public.guard_report_worker_role() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  if new.kind='work' and not exists(select 1 from workers w join profiles p on p.id=w.user_id
    where w.id=new.worker_id and w.active and p.role='worker')
    then raise exception 'Solo los trabajadores activos pueden registrar labores'; end if;
  return new;
end $$;
create trigger guard_report_worker_role before insert on public.reports
for each row execute function public.guard_report_worker_role();
commit;
