import { SUPABASE_KEY, SUPABASE_URL } from '../lib/supabase';

export interface PortalQuestion { id: string; number: number; text: string; qtype: 'likert4' | 'abierta' }
export interface PortalState {
  participant_code: string;
  session_date: string;
  dynamic: { number: number; name: string; topic: string | null };
  group_code: 'A' | 'B' | null;
  purposes: string[];
  expires_at: string;
  demographic: { submitted: boolean; prefill: { age: number | null; grade: number | null }; gender: string | null; first_name: string | null };
  questionnaire: null | {
    code: string; title: string; intro: string; status: 'sin_iniciar' | 'borrador' | 'entregado';
    questions: PortalQuestion[]; answers: Record<string, { n: number | null; t: string | null }>;
  };
  summary: { status: 'sin_iniciar' | 'borrador' | 'entregado'; text: string | null; started_at: string | null; topic: string | null };
}

export class PortalError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

/** Llama a la Edge Function participant-portal (sin sesión de personal). */
export async function portalCall<T>(body: Record<string, unknown>): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/participant-portal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY },
      body: JSON.stringify(body),
    });
  } catch {
    throw new PortalError('Sin conexión. Revisa el internet e inténtalo de nuevo.', 0);
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new PortalError(json.error ?? 'No se pudo completar la operación.', res.status);
  return json.data as T;
}
