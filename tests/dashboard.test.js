import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
test('resumen limitado: 5 recientes, total real de hoy, última nota por campo y permisos', async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth; create schema storage; create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.user_id',true),'')::uuid $$;
      create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
      create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
      create function storage.foldername(path text) returns text[] language sql immutable as $$ select string_to_array(path,'/') $$;`);
    for (const file of ['001_initial.sql','002_cycle_closure_reports.sql','003_rut_accounts.sql','004_report_performance.sql']) await db.exec(await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), 'utf8'));
    const admin = '10000000-0000-0000-0000-000000000001', worker = '10000000-0000-0000-0000-000000000002';
    await db.query('insert into auth.users values($1),($2)', [admin,worker]);
    await db.query("insert into profiles values($1,'admin'),($2,'worker')", [admin,worker]);
    const person = (await db.query("insert into workers(user_id,rut,name,phone) values($1,'123456785','Persona de prueba','123') returning id", [worker])).rows[0].id;
    const fields = (await db.query('select * from fields order by name')).rows;
    await db.query(`insert into reports(id,worker_id,field_id,task_id,worker_name,rut,field_name,task_name,cycle,work_day,notes,photo_path,created_at)
      select gen_random_uuid(),$1,$2,$3,'Persona','123456785','Campo 1','Labor',1,(now() at time zone 'America/Santiago')::date,'Actividad '||n,'foto',now()-n*interval '1 minute' from generate_series(1,40) n`, [person,fields[0].id,fields[0].tasks[0].id]);
    await db.query(`insert into reports(id,worker_id,field_id,task_id,worker_name,rut,field_name,task_name,cycle,work_day,notes,photo_path,created_at)
      values(gen_random_uuid(),$1,$2,$3,'Persona','123456785','Campo 2','Labor',1,(now() at time zone 'America/Santiago')::date,'Última nota del campo menos activo','foto',now()-interval '2 days')`, [person,fields[1].id,fields[1].tasks[0].id]);
    await db.exec('grant usage on schema public,auth to authenticated; grant select on all tables in schema public to authenticated;');
    await db.query("select set_config('test.user_id',$1,false)",[admin]); await db.exec('set role authenticated');
    const summary = (await db.query('select dashboard_summary() as data')).rows[0].data;
    assert.equal(summary.recent.length,5); assert.equal(summary.today_count,41); assert.equal(summary.workers,1);
    assert.equal(summary.fields.length,2); assert.equal(summary.last_by_field.length,2);
    assert.equal(summary.last_by_field.find(r=>r.field_id===fields[1].id).notes,'Última nota del campo menos activo');
    await db.exec('reset role'); await db.query("select set_config('test.user_id',$1,false)",[worker]); await db.exec('set role authenticated');
    await assert.rejects(db.query('select dashboard_summary()'),/reservado al administrador/);
    await db.exec('reset role');
  } finally { await db.close(); }
});
