import { createClient } from 'npm:@supabase/supabase-js@2';
const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers });
  if (request.method !== 'POST') return reply({ error: 'Método no permitido' }, 405);
  const denied = () => reply({ error: 'RUT o contraseña incorrectos, o cuenta no habilitada.' }, 401);
  try {
    const body = await request.json();
    const rut = String(body.rut || '').replace(/[.\s-]/g, '').toUpperCase();
    if (!/^\d{7,8}[\dK]$/.test(rut) || typeof body.password !== 'string' || !body.password || body.password.length > 1024) return denied();
    const url = Deno.env.get('SUPABASE_URL')!;
    const options = { auth: { persistSession: false, autoRefreshToken: false } };
    const server = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, options);
    const { data: account, error } = await server.from('workers').select('user_id,active').eq('rut', rut).maybeSingle();
    if (error || !account?.active || !account.user_id) return denied();
    const { data: profile } = await server.from('profiles').select('role').eq('id', account.user_id).maybeSingle();
    if (!profile || !['admin', 'worker'].includes(profile.role)) return denied();
    const { data: identity, error: identityError } = await server.auth.admin.getUserById(account.user_id);
    if (identityError || !identity.user?.email) return denied();
    const auth = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, options);
    const { data: login, error: loginError } = await auth.auth.signInWithPassword({ email: identity.user.email, password: body.password });
    if (loginError || !login.session || login.user?.id !== account.user_id) return denied();
    return reply({ access_token: login.session.access_token, refresh_token: login.session.refresh_token });
  } catch { return denied(); }
});
