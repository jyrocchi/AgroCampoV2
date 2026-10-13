-- Ejecutar una vez en un proyecto Supabase nuevo desde SQL Editor.
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('admin', 'worker'))
);
create function public.is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from profiles where id = auth.uid() and role = 'admin');
$$;
create table public.fields (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 100),
  hectares numeric not null default 0 check (hectares >= 0),
  active boolean not null default true,
  tasks jsonb not null,
  current_task uuid,
  stage_started date,
  cycle integer not null default 1 check (cycle > 0),
  closed boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.workers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users(id),
  rut text not null unique,
  name text not null check (length(trim(name)) between 1 and 150),
  phone text not null check (length(phone) <= 30),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.stage_runs (
  id uuid primary key default gen_random_uuid(),
  field_id uuid not null references public.fields(id),
  task_id uuid not null,
  task_name text not null,
  cycle integer not null,
  started_on date not null,
  closed_on date,
  status text not null default 'in_progress' check (status in ('in_progress', 'completed')),
  close_reason text,
  unique(field_id, task_id, cycle)
);
create table public.reports (
  id uuid primary key,
  worker_id uuid not null references public.workers(id),
  field_id uuid not null references public.fields(id),
  task_id uuid not null,
  worker_name text not null,
  rut text not null,
  field_name text not null,
  task_name text not null,
  cycle integer not null,
  work_day date not null,
  notes text not null default '' check (length(notes) <= 2000),
  photo_path text not null,
  created_at timestamptz not null default now()
);
create index reports_work_day on public.reports(work_day);
create index reports_field on public.reports(field_id, cycle);
create index reports_worker on public.reports(worker_id);
alter table public.profiles enable row level security;
alter table public.fields enable row level security;
alter table public.workers enable row level security;
alter table public.stage_runs enable row level security;
alter table public.reports enable row level security;
create policy profile_read on public.profiles for select to authenticated using (id = auth.uid() or public.is_admin());
create policy fields_read on public.fields for select to authenticated using (public.is_admin() or (active and exists(select 1 from public.workers where user_id = auth.uid() and active)));
create policy fields_admin_insert on public.fields for insert to authenticated with check (public.is_admin());
create policy fields_admin_update on public.fields for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy workers_read on public.workers for select to authenticated using (public.is_admin() or user_id = auth.uid());
-- Las escrituras de trabajadores y cuentas pasan por la función manage-worker.
create policy reports_read on public.reports for select to authenticated using (public.is_admin() or exists(select 1 from public.workers where id = worker_id and user_id = auth.uid()));
create policy runs_read on public.stage_runs for select to authenticated using (public.is_admin());

create function public.valid_rut(value text) returns boolean language plpgsql immutable as $$
declare total integer := 0; multiplier integer := 2; i integer; digit integer; expected text;
begin
  if value !~ '^[0-9]{7,8}[0-9K]$' then return false; end if;
  for i in reverse length(value)-1..1 loop
    total := total + substring(value from i for 1)::integer * multiplier;
    multiplier := case when multiplier = 7 then 2 else multiplier + 1 end;
  end loop;
  digit := 11 - total % 11;
  expected := case when digit = 11 then '0' when digit = 10 then 'K' else digit::text end;
  return right(value, 1) = expected;
end $$;
alter table public.workers add constraint workers_valid_rut check (public.valid_rut(rut));

create function public.submit_report(p_id uuid, p_field uuid, p_task uuid, p_cycle integer, p_day date, p_notes text, p_photo text)
returns void language plpgsql security definer set search_path = public as $$
declare w workers%rowtype; f fields%rowtype; task jsonb; current_index integer; next_index integer;
begin
  select * into w from workers where user_id = auth.uid() and active;
  if w.id is null then raise exception 'Trabajador no habilitado'; end if;
  -- El bloqueo serializa cambios del mismo campo y reintentos concurrentes.
  select * into f from fields where id = p_field and active for update;
  if f.id is null then raise exception 'Campo no disponible'; end if;
  if exists(select 1 from reports where id = p_id and worker_id = w.id) then return; end if;
  if exists(select 1 from reports where id = p_id) then raise exception 'Identificador de registro no válido'; end if;
  if f.closed then raise exception 'El ciclo está cerrado'; end if;
  if p_cycle is distinct from f.cycle then raise exception 'El registro pertenece a un ciclo anterior'; end if;
  if p_day is null or p_day > (now() at time zone 'America/Santiago')::date then raise exception 'Fecha de trabajo no válida'; end if;
  if p_photo <> auth.uid()::text || '/' || p_id::text || '.jpg' then raise exception 'Foto no válida'; end if;
  if not exists(select 1 from storage.objects where bucket_id = 'photos' and name = p_photo) then raise exception 'Debes subir una foto antes de registrar'; end if;
  select item, position into task, next_index from (
    select item, row_number() over (order by ord)::integer as position
    from jsonb_array_elements(f.tasks) with ordinality as t(item, ord) where (item->>'active')::boolean
  ) ordered where (item->>'id')::uuid = p_task;
  if task is null then raise exception 'Etapa no disponible'; end if;
  select position into current_index from (
    select item, row_number() over (order by ord)::integer as position
    from jsonb_array_elements(f.tasks) with ordinality as t(item, ord) where (item->>'active')::boolean
  ) ordered where (item->>'id')::uuid = f.current_task;
  if f.current_task is null and next_index <> 1 then raise exception 'Comienza por la primera etapa'; end if;
  if f.current_task is not null and (current_index is null or next_index not in (current_index, current_index + 1)) then raise exception 'Solo puedes continuar la etapa actual o iniciar la siguiente'; end if;
  if p_task is distinct from f.current_task then
    if f.stage_started is not null and p_day < f.stage_started then raise exception 'Un registro anterior no puede cambiar la etapa actual'; end if;
    update stage_runs set status = 'completed', closed_on = p_day, close_reason = 'Inicio de la siguiente etapa' where field_id = f.id and cycle = f.cycle and status = 'in_progress';
    insert into stage_runs(field_id, task_id, task_name, cycle, started_on) values(f.id, p_task, task->>'name', f.cycle, p_day);
    update fields set current_task = p_task, stage_started = p_day where id = f.id;
  end if;
  insert into reports(id, worker_id, field_id, task_id, worker_name, rut, field_name, task_name, cycle, work_day, notes, photo_path)
  values(p_id, w.id, f.id, p_task, w.name, w.rut, f.name, task->>'name', f.cycle, p_day, coalesce(p_notes, ''), p_photo);
end $$;
revoke all on function public.submit_report(uuid, uuid, uuid, integer, date, text, text) from public, anon;
grant execute on function public.submit_report(uuid, uuid, uuid, integer, date, text, text) to authenticated;

-- Protege el orden y el estado de etapas, incluso ante peticiones directas.
create function public.guard_field_update() returns trigger language plpgsql set search_path = public as $$
declare old_ids jsonb; new_ids jsonb; last_task uuid; t jsonb;
begin
  if jsonb_typeof(new.tasks) <> 'array' or jsonb_array_length(new.tasks) = 0 then raise exception 'El campo necesita etapas'; end if;
  for t in select value from jsonb_array_elements(new.tasks) loop
    if t->>'id' is null or t->>'name' is null or length(trim(t->>'name')) not between 1 and 100 or jsonb_typeof(t->'active') <> 'boolean' then raise exception 'Etapa no válida'; end if;
    perform (t->>'id')::uuid;
  end loop;
  if (select count(*) from jsonb_array_elements(new.tasks)) <> (select count(distinct value->>'id') from jsonb_array_elements(new.tasks)) then raise exception 'Etapas duplicadas'; end if;
  if not exists(select 1 from jsonb_array_elements(new.tasks) where (value->>'active')::boolean) then raise exception 'El campo necesita una etapa activa'; end if;
  if tg_op = 'UPDATE' and public.is_admin() then
    if new.current_task is distinct from old.current_task or new.stage_started is distinct from old.stage_started then
      if not (old.closed and new.cycle = old.cycle + 1 and new.current_task is null and new.stage_started is null and not new.closed) then raise exception 'La etapa cambia al recibir registros'; end if;
    end if;
    if new.cycle <> old.cycle and not (old.closed and new.cycle = old.cycle + 1 and new.current_task is null and not new.closed) then raise exception 'Cierra el ciclo antes de comenzar otro'; end if;
    if old.current_task is not null and new.cycle = old.cycle then
      select jsonb_agg(item->>'id' order by ord) into old_ids from jsonb_array_elements(old.tasks) with ordinality t(item,ord) where (item->>'active')::boolean and ord <= (select ord from jsonb_array_elements(old.tasks) with ordinality s(item,ord) where (item->>'id')::uuid = old.current_task);
      select jsonb_agg(item->>'id' order by ord) into new_ids from jsonb_array_elements(new.tasks) with ordinality t(item,ord) where (item->>'active')::boolean and ord <= (select ord from jsonb_array_elements(new.tasks) with ordinality s(item,ord) where (item->>'id')::uuid = old.current_task);
      if old_ids is distinct from new_ids then raise exception 'No puedes retirar ni reordenar etapas iniciadas'; end if;
    end if;
    if new.closed and not old.closed then
      select (item->>'id')::uuid into last_task from jsonb_array_elements(new.tasks) with ordinality t(item,ord) where (item->>'active')::boolean order by ord desc limit 1;
      if new.current_task is null or new.current_task <> last_task then raise exception 'Solo puedes cerrar desde la última etapa'; end if;
      update stage_runs set status='completed', closed_on=(now() at time zone 'America/Santiago')::date, close_reason='Cierre de ciclo por administrador' where field_id=old.id and cycle=old.cycle and status='in_progress';
    end if;
    if old.closed and not new.closed and new.cycle = old.cycle then raise exception 'Inicia un nuevo ciclo para reabrir el campo'; end if;
  end if;
  return new;
end $$;
create trigger guard_field before insert or update on public.fields for each row execute function public.guard_field_update();
-- El trigger necesita cerrar ejecuciones con el rol del dueño de la función.
alter function public.guard_field_update() security definer;

insert into public.fields(name, tasks)
select 'Campo ' || n, (select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'name', name, 'active', true) order by ord)
  from unnest(array['Preparación del terreno','Siembra','Riego','Cosecha']) with ordinality t(name,ord))
from generate_series(1,2) n;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values('photos', 'photos', false, 2097152, array['image/jpeg']);
create policy photos_read on storage.objects for select to authenticated using (bucket_id = 'photos' and (public.is_admin() or (storage.foldername(name))[1] = auth.uid()::text));
create policy photos_insert on storage.objects for insert to authenticated with check (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text and exists(select 1 from public.workers where user_id=auth.uid() and active));
create policy photos_update on storage.objects for update to authenticated using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text and not exists(select 1 from public.reports where photo_path=name)) with check (bucket_id='photos' and (storage.foldername(name))[1]=auth.uid()::text);
