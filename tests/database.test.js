import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

test('migración PostgreSQL: etapas, idempotencia, archivo, permisos y cierre de ciclo', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth; create schema storage;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.user_id', true), '')::uuid $$;
      create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
      create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text);
      create function storage.foldername(path text) returns text[] language sql immutable as $$ select string_to_array(path, '/') $$;
    `);
    await db.exec(await readFile(new URL('../supabase/migrations/001_initial.sql', import.meta.url), 'utf8'));
    assert.equal((await db.query('select * from fields')).rows.length, 2);
    const workerId = '10000000-0000-0000-0000-000000000001', adminId = '10000000-0000-0000-0000-000000000002';
    await db.query('insert into auth.users values ($1), ($2)', [workerId, adminId]);
    await db.query("insert into profiles values ($1, 'worker'), ($2, 'admin')", [workerId, adminId]);
    await db.query("insert into workers(user_id,rut,name,phone) values($1,'123456785','Ana Trabajadora','+56912345678')", [workerId]);
    await db.query("select set_config('test.user_id', $1, false)", [workerId]);
    const field = (await db.query('select * from fields limit 1')).rows[0];
    const submit = async (id, task, day = '2026-01-10', cycle = 1) => {
      const path = `${workerId}/${id}.jpg`;
      await db.query("insert into storage.objects(bucket_id,name) values('photos',$1)", [path]);
      return db.query('select submit_report($1,$2,$3,$4,$5,$6,$7)', [id, field.id, task, cycle, day, 'Observación', path]);
    };
    const ids = [1,2,3,4,5,6,7].map(n => `20000000-0000-0000-0000-${String(n).padStart(12,'0')}`);
    await assert.rejects(submit(ids[0], field.tasks[1].id), /primera etapa/);
    await submit(ids[1], field.tasks[0].id);
    await submit(ids[2], field.tasks[0].id, '2026-01-11');
    assert.equal((await db.query('select * from stage_runs')).rows.length, 1);
    assert.equal((await db.query('select status from stage_runs')).rows[0].status, 'in_progress');
    await submit(ids[3], field.tasks[1].id, '2026-01-12');
    assert.equal((await db.query("select count(*)::int as n from stage_runs where status='completed'")).rows[0].n, 1);
    await assert.rejects(submit(ids[4], field.tasks[0].id), /actual o iniciar/);
    await db.query('select submit_report($1,$2,$3,1,$4,$5,$6)', [ids[3], field.id, field.tasks[1].id, '2026-01-12', '', `${workerId}/${ids[3]}.jpg`]);
    assert.equal((await db.query('select count(*)::int as n from reports')).rows[0].n, 3);
    await db.query("select set_config('test.user_id', $1, false)", [adminId]);
    await assert.rejects(db.query('update fields set closed=true where id=$1', [field.id]), /última etapa/);
    const tasks = structuredClone(field.tasks); tasks[0].active = false;
    await assert.rejects(db.query('update fields set tasks=$1 where id=$2', [JSON.stringify(tasks), field.id]), /iniciadas/);
    await db.query("select set_config('test.user_id', $1, false)", [workerId]);
    await submit(ids[5], field.tasks[2].id, '2026-01-13');
    await submit(ids[6], field.tasks[3].id, '2026-01-14');
    await db.query("select set_config('test.user_id', $1, false)", [adminId]);
    await db.query('update fields set closed=true where id=$1', [field.id]);
    assert.equal((await db.query("select count(*)::int as n from stage_runs where status='in_progress'")).rows[0].n, 0);
    // La migración recupera un cierre realizado antes de tener registros de fin de ciclo.
    await db.exec(await readFile(new URL('../supabase/migrations/002_cycle_closure_reports.sql', import.meta.url), 'utf8'));
    let closures = (await db.query("select * from reports where kind='cycle_closed'")).rows;
    assert.equal(closures.length, 1);
    assert.equal(closures[0].cycle, 1);
    assert.equal(closures[0].recovered, true);
    assert.equal(closures[0].worker_id, null);
    assert.equal(closures[0].task_name, 'Fin de ciclo');
    assert.ok(closures[0].work_day);
    await db.query('update fields set cycle=cycle+1,current_task=null,stage_started=null,closed=false where id=$1', [field.id]);
    assert.equal((await db.query('select cycle from fields where id=$1', [field.id])).rows[0].cycle, 2);
    await db.query("select set_config('test.user_id', $1, false)", [workerId]);
    for (let n = 0; n < 4; n++) await submit(`30000000-0000-0000-0000-${String(n + 1).padStart(12, '0')}`, field.tasks[n].id, '2026-01-15', 2);
    await db.query("select set_config('test.user_id', $1, false)", [adminId]);
    await db.query('update fields set closed=true where id=$1', [field.id]);
    await db.query('update fields set closed=true where id=$1', [field.id]);
    closures = (await db.query("select * from reports where kind='cycle_closed' order by cycle")).rows;
    assert.equal(closures.length, 2);
    assert.equal(closures[1].recovered, false);
    assert.equal(closures[1].closed_by, adminId);
    assert.equal(closures[1].field_name, field.name);
    await db.query('update fields set cycle=cycle+1,current_task=null,stage_started=null,closed=false where id=$1', [field.id]);
    assert.equal((await db.query("select count(*)::int as n from reports where kind='cycle_closed'")).rows[0].n, 2);
    // Simula el rol API real para verificar RLS, no el dueño de las tablas.
    await db.exec('grant usage on schema public, auth to authenticated; grant select,insert,update,delete on all tables in schema public to authenticated;');
    await db.query("select set_config('test.user_id', $1, false)", [workerId]);
    await db.exec('set role authenticated');
    assert.equal((await db.query('select * from workers')).rows.length, 1);
    assert.equal((await db.query("select * from reports where kind='cycle_closed'")).rows.length, 0);
    assert.equal((await db.query("update fields set name='Cambio prohibido' returning id")).rows.length, 0);
    await assert.rejects(db.query("insert into profiles(id,role) values(gen_random_uuid(),'admin')"), /row-level security/);
    await db.exec('reset role');
  } finally { await db.close(); }
});
