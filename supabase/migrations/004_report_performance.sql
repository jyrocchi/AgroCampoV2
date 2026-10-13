-- Ejecutar una vez después de 003. Optimiza lecturas y entrega un resumen limitado.
begin;
create index if not exists reports_created_cursor on public.reports(created_at desc, id desc);
create index if not exists reports_field_cycle_recent on public.reports(field_id, cycle, created_at desc, id desc);
create index if not exists reports_field_day on public.reports(field_id, work_day, created_at desc, id desc);
create index if not exists reports_worker_day on public.reports(worker_id, work_day, created_at desc, id desc);

create or replace function public.dashboard_summary() returns jsonb
language plpgsql stable security invoker set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Acceso reservado al administrador' using errcode='42501'; end if;
  return jsonb_build_object(
    'fields', (select coalesce(jsonb_agg(to_jsonb(f) order by f.created_at,f.id),'[]'::jsonb) from fields f),
    'workers', (select count(*) from workers w left join profiles p on p.id=w.user_id where w.active and coalesce(p.role,'worker')='worker'),
    'today_count', (select count(*) from reports where work_day=(now() at time zone 'America/Santiago')::date),
    'recent', (select coalesce(jsonb_agg(to_jsonb(recent) order by recent.created_at desc,recent.id desc),'[]'::jsonb)
      from (select * from reports order by created_at desc,id desc limit 5) recent),
    'last_by_field', (select coalesce(jsonb_agg(to_jsonb(last_report)),'[]'::jsonb)
      from fields f cross join lateral (
        select r.id,r.field_id,r.cycle,r.work_day,r.created_at,r.notes
        from reports r where r.field_id=f.id and r.cycle=f.cycle
        order by r.created_at desc,r.id desc limit 1
      ) last_report where f.active)
  );
end $$;
revoke all on function public.dashboard_summary() from public,anon;
grant execute on function public.dashboard_summary() to authenticated;
notify pgrst, 'reload schema';
commit;
