// Edge Function: participant-portal
// Único punto de entrada para los formularios de participantes (sin cuenta).
// Valida el código temporal en la base de datos (funciones portal_*) y solo
// permite operar sobre el participante, sesión y dinámica asociados a ese código.
// La service role key vive solo aquí (variable de entorno del servidor).
import { createClient } from 'npm:@supabase/supabase-js@2';

const ALLOWED_ORIGIN = Deno.env.get('ALLOWED_ORIGIN') ?? '*';
const cors = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const CODE_RE = /^[A-Za-z0-9]{4}-?[A-Za-z0-9]{4}-?[A-Za-z0-9]{4}$/;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

function friendly(message: string): { status: number; error: string } {
  if (/no válido|vencido/i.test(message)) return { status: 401, error: 'El código no es válido o ya venció. Pide uno nuevo al equipo.' };
  if (/ya fue entregado|ya registraste/i.test(message)) return { status: 409, error: message };
  if (/no habilitado|No hay cuestionario/i.test(message)) return { status: 403, error: message };
  return { status: 400, error: 'No se pudo completar la operación. Intenta de nuevo.' };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);

  const raw = await req.text();
  if (raw.length > 60_000) return json({ error: 'Solicitud demasiado grande' }, 413);
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: 'JSON inválido' }, 400);
  }

  const code = String(body.code ?? '').trim();
  if (!CODE_RE.test(code)) return json({ error: 'El código no es válido o ya venció. Pide uno nuevo al equipo.' }, 401);

  let fn: string;
  let args: Record<string, unknown>;
  switch (body.action) {
    case 'open':
      fn = 'portal_open';
      args = { p_code: code };
      break;
    case 'save_demographic':
      fn = 'portal_save_demographic';
      args = { p_code: code, p_data: body.data ?? {} };
      break;
    case 'save_questionnaire':
      fn = 'portal_save_questionnaire';
      args = { p_code: code, p_answers: body.answers ?? {}, p_submit: body.submit === true };
      break;
    case 'save_summary':
      fn = 'portal_save_summary';
      args = { p_code: code, p_text: String(body.text ?? ''), p_submit: body.submit === true, p_started_at: body.started_at ?? null };
      break;
    default:
      return json({ error: 'Acción no válida' }, 400);
  }

  const { data, error } = await admin.rpc(fn, args);
  if (error) {
    const f = friendly(error.message);
    return json({ error: f.error }, f.status);
  }
  return json({ data });
});
