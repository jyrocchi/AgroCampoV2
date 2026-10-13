import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

test('cuentas por RUT: roles atómicos, permisos, vinculación y baja de administradores', async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth; create schema storage;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.user_id',true),'')::uuid $$;
      create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
      create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
      create function storage.foldername(path text) returns text[] language sql immutable as $$ select string_to_array(path,'/') $$;`);
    for (const file of ['001_initial.sql', '002_cycle_closure_reports.sql', '003_rut_accounts.sql']) await db.exec(await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), 'utf8'));
    const owner = '10000000-0000-0000-0000-000000000001', other = '10000000-0000-0000-0000-000000000002', worker = '10000000-0000-0000-0000-000000000003';
    await db.query('insert into auth.users values($1),($2),($3)', [owner, other, worker]);
    await db.query("insert into profiles values($1,'admin')", [owner]);
    const save = (actor, id, rut, role, active = true) => db.query('select manage_account($1,$2,$2,$3,$4,$5,$6,$7)', [actor, id, rut, 'Nombre de prueba', '+56912345678', role, active]);
    // El administrador original mantiene la cuenta Auth y asocia su RUT.
    await save(owner, owner, '6000000K', 'admin');
    await save(owner, other, '111111111', 'admin');
    await save(owner, worker, '123456785', 'worker');
    assert.equal((await db.query('select count(*)::int as n from workers')).rows[0].n, 3);
    assert.equal((await db.query('select role from profiles where id=$1', [other])).rows[0].role, 'admin');
    await assert.rejects(save(worker, other, '111111111', 'admin'), /reservado al administrador/);
    await assert.rejects(save(owner, owner, '6000000K', 'admin', false), /propia cuenta/);
    await assert.rejects(save(owner, worker, '123456784', 'worker'), /identidad/);
    await save(owner, other, '111111111', 'admin', false);
    await db.query("select set_config('test.user_id',$1,false)", [other]);
    assert.equal((await db.query('select is_admin() as allowed')).rows[0].allowed, false);
    await assert.rejects(save(other, owner, '6000000K', 'admin'), /reservado al administrador/);
    await db.query("select set_config('test.user_id',$1,false)", [owner]);
    assert.equal((await db.query('select is_admin() as allowed')).rows[0].allowed, true);
    const field = (await db.query('select * from fields limit 1')).rows[0];
    await assert.rejects(db.query("insert into reports(id,worker_id,field_id,task_id,worker_name,rut,field_name,task_name,cycle,work_day,photo_path) values(gen_random_uuid(),$1,$2,$3,'Admin','6000000K','Campo','Labor',1,current_date,'foto')", [owner, field.id, field.tasks[0].id]), /Solo los trabajadores/);
    await db.exec('grant usage on schema public,auth to authenticated; grant select on all tables in schema public to authenticated;');
    await db.query("select set_config('test.user_id',$1,false)", [worker]);
    await db.exec('set role authenticated');
    assert.equal((await db.query('select * from workers')).rows.length, 1);
    assert.equal((await db.query('select * from profiles')).rows.length, 1);
    await assert.rejects(save(worker, worker, '123456785', 'admin'), /permission denied/);
    await db.exec('reset role');
  } finally { await db.close(); }
});
