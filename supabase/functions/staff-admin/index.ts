// Edge Function: staff-admin
// Permite al ADMINISTRADOR crear cuentas del personal sin habilitar el registro público.
// Verifica el JWT del solicitante y su rol 'admin' en public.profiles.
import { createClient } from 'npm:@supabase/supabase-js@2';

const ALLOWED_ORIGIN = Deno.env.get('ALLOWED_ORIGIN') ?? '*';
const cors = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};
const ROLES = ['admin', 'facilitador_a', 'instructor_b', 'observador'];

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);

  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: userData, error: userErr } = await admin.auth.getUser(jwt);
  if (userErr || !userData.user) return json({ error: 'Sesión no válida' }, 401);
  const { data: me } = await admin.from('profiles').select('role, active').eq('id', userData.user.id).single();
  if (!me || me.role !== 'admin' || !me.active) return json({ error: 'Solo administración' }, 403);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'JSON inválido' }, 400);
  }

  if (body.action === 'create_user') {
    const email = String(body.email ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');
    const fullName = String(body.full_name ?? '').trim().slice(0, 120);
    const role = String(body.role ?? '');
    const groups = Array.isArray(body.allowed_groups) ? body.allowed_groups.filter((g) => g === 'A' || g === 'B') : [];
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'Correo inválido' }, 400);
    if (password.length < 10) return json({ error: 'La contraseña inicial debe tener al menos 10 caracteres' }, 400);
    if (!ROLES.includes(role)) return json({ error: 'Rol inválido' }, 400);

    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    if (error || !data.user) return json({ error: error?.message ?? 'No se pudo crear el usuario' }, 400);
    const { error: pErr } = await admin
      .from('profiles')
      .upsert({ id: data.user.id, email, full_name: fullName, role, allowed_groups: groups, active: true });
    if (pErr) return json({ error: pErr.message }, 400);
    return json({ data: { id: data.user.id } });
  }

  if (body.action === 'set_password') {
    const id = String(body.user_id ?? '');
    const password = String(body.password ?? '');
    if (password.length < 10) return json({ error: 'La contraseña debe tener al menos 10 caracteres' }, 400);
    const { error } = await admin.auth.admin.updateUserById(id, { password });
    if (error) return json({ error: error.message }, 400);
    return json({ data: { ok: true } });
  }

  return json({ error: 'Acción no válida' }, 400);
});
