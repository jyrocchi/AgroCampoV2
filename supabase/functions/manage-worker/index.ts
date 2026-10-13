import { createClient } from 'npm:@supabase/supabase-js@2';
const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Content-Type': 'application/json' };
const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers });
  if (request.method !== 'POST') return response({ error: 'Método no permitido' }, 405);
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const token = request.headers.get('Authorization')?.replace(/^Bearer /i, '');
  if (!token) return response({ error: 'Sesión requerida' }, 401);
  const { data: auth, error: authError } = await admin.auth.getUser(token);
  if (authError || !auth.user) return response({ error: 'Sesión no válida' }, 401);
  const { data: profile } = await admin.from('profiles').select('role').eq('id', auth.user.id).single();
  if (profile?.role !== 'admin') return response({ error: 'Acceso reservado al administrador' }, 403);
  const { data: callerAccount } = await admin.from('workers').select('active').eq('user_id', auth.user.id).maybeSingle();
  if (callerAccount?.active === false) return response({ error: 'Cuenta no habilitada' }, 403);
  try {
    const { worker, password } = await request.json();
    if (!worker?.id || !worker?.name?.trim() || !worker?.rut || !worker?.phone) throw new Error('Completa los datos de la cuenta');
    const role = worker.role || 'worker';
    if (!['admin', 'worker'].includes(role) || worker.name.trim().length > 150 || worker.phone.trim().length > 30) throw new Error('Datos de cuenta no válidos');
    const { data: valid } = await admin.rpc('valid_rut', { value: worker.rut });
    if (!valid) throw new Error('RUT no válido');
    const { data: existing, error: readError } = await admin.from('workers').select('*').eq('id', worker.id).maybeSingle();
    if (readError) throw readError;
    let userId = existing?.user_id;
    let created = false;
    if (existing && existing.rut !== worker.rut) throw new Error('No se puede cambiar el RUT de una cuenta existente');
    if (password && password.length < 8) throw new Error('La contraseña debe tener al menos 8 caracteres');
    if (!existing && worker.user_id) {
      // Vincula un RUT a un administrador previamente creado con correo.
      const { data: target } = await admin.from('profiles').select('role').eq('id', worker.user_id).maybeSingle();
      if (target?.role !== 'admin' || role !== 'admin') throw new Error('Solo se puede asociar una cuenta administrativa existente');
      const { data: identity, error } = await admin.auth.admin.getUserById(worker.user_id);
      if (error || !identity.user) throw new Error('La cuenta existente no está disponible');
      userId = identity.user.id;
    } else if (!existing) {
      if (!password) throw new Error('Se requiere una contraseña inicial');
      const { data, error } = await admin.auth.admin.createUser({ email: `${worker.rut.toLowerCase()}@trabajadores.agrocamp.local`, password, email_confirm: true });
      if (error) throw error;
      userId = data.user.id;
      created = true;
    }
    const { error } = await admin.rpc('manage_account', { p_actor: auth.user.id, p_id: worker.id, p_user: userId, p_rut: worker.rut, p_name: worker.name, p_phone: worker.phone, p_role: role, p_active: worker.active === true });
    if (error) {
      if (created) await admin.auth.admin.deleteUser(userId);
      throw error;
    }
    if (!created && password) {
      const { error } = await admin.auth.admin.updateUserById(userId, { password });
      if (error) throw new Error('Datos guardados, pero no se pudo cambiar la contraseña. Intenta nuevamente.');
    }
    return response({ ok: true });
  } catch (error) { return response({ error: error instanceof Error ? error.message : 'No se pudo guardar el trabajador' }, 400); }
});
