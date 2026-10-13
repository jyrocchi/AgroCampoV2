-- Ejecutar después de 001_initial.sql. También actualiza proyectos existentes.
begin;
alter table public.reports
  add column kind text not null default 'work' check (kind in ('work', 'cycle_closed')),
  add column recovered boolean not null default false,
  add column closed_by uuid references auth.users(id),
  alter column worker_id drop not null,
  alter column task_id drop not null,
  alter column work_day drop not null;
alter table public.reports add constraint report_kind_data check (
  (kind = 'work' and worker_id is not null and task_id is not null and work_day is not null)
  or (kind = 'cycle_closed' and worker_id is null and photo_path = '')
);
create unique index reports_one_cycle_closure on public.reports(field_id, cycle) where kind = 'cycle_closed';

create function public.record_cycle_closure() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into reports(id, kind, field_id, field_name, cycle, worker_name, rut, task_name, work_day, notes, photo_path, closed_by)
  values(gen_random_uuid(), 'cycle_closed', new.id, new.name, new.cycle, 'Administrador', '', 'Fin de ciclo',
    (now() at time zone 'America/Santiago')::date,
    'Ciclo completado. Campo listo para iniciar un nuevo ciclo.', '', auth.uid())
  on conflict (field_id, cycle) where kind = 'cycle_closed' do nothing;
  return new;
end $$;
create trigger report_cycle_closure after update on public.fields
for each row when (new.closed and not old.closed)
execute function public.record_cycle_closure();

-- Recupera los cierres anteriores, incluso si ya se inició un ciclo nuevo.
-- La fecha proviene del historial de etapas. Si no existe, queda NULL:
-- nunca se usa la fecha de migración como si fuera la fecha real del cierre.
insert into public.reports(id, kind, recovered, field_id, field_name, cycle, worker_name, rut, task_name, work_day, notes, photo_path)
select gen_random_uuid(), 'cycle_closed', true, f.id,
  coalesce((select r.field_name from reports r where r.field_id=f.id and r.cycle=c.cycle and r.kind='work' order by r.created_at desc limit 1), f.name),
  c.cycle, 'Administrador', '', 'Fin de ciclo', history.closed_on,
  case when history.closed_on is null then 'Ciclo completado. Cierre recuperado del estado guardado; fecha original no disponible.'
    else 'Ciclo completado. Cierre recuperado del historial de etapas.' end, ''
from public.fields f
cross join lateral generate_series(1, case when f.closed then f.cycle else f.cycle-1 end) c(cycle)
left join lateral (
  select max(s.closed_on) as closed_on from public.stage_runs s
  where s.field_id=f.id and s.cycle=c.cycle and s.close_reason='Cierre de ciclo por administrador'
) history on true
on conflict (field_id, cycle) where kind = 'cycle_closed' do nothing;
commit;
