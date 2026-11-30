import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const isConfigured = Boolean(url && key);
export const SUPABASE_URL = url ?? '';
export const SUPABASE_KEY = key ?? '';

// La sesión del personal se guarda en sessionStorage: se borra al cerrar la pestaña,
// lo que evita dejar sesiones abiertas en dispositivos compartidos.
export const supabase = createClient(url || 'http://localhost:54321', key || 'not-configured', {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
    storage: typeof window !== 'undefined' ? window.sessionStorage : undefined,
    storageKey: 'tbs-jornada-auth',
  },
  realtime: { params: { eventsPerSecond: 5 } },
});

/** Distingue fallas de red (reintentables) de errores de validación/permisos. */
export function isNetworkError(err: unknown): boolean {
  if (!err) return false;
  const msg = (err as { message?: string }).message ?? String(err);
  return /failed to fetch|networkerror|network request failed|load failed|fetch failed|timeout|ERR_INTERNET|ECONN/i.test(msg) ||
    (typeof navigator !== 'undefined' && navigator.onLine === false);
}

export function errorMessage(err: unknown): string {
  if (!err) return 'Error desconocido';
  const e = err as { message?: string; code?: string; details?: string };
  const msg = e.message ?? String(err);
  if (isNetworkError(err)) return 'Sin conexión con el servidor. El registro quedó pendiente de sincronización.';
  if (/row-level security|permission denied|42501/i.test(msg)) return 'No tienes permiso para realizar esta operación.';
  if (/duplicate key|23505/i.test(msg)) return 'Ya existe un registro con esos datos.';
  if (/check constraint|23514/i.test(msg)) return 'Algún dato no cumple con el formato permitido.';
  return msg;
}

export function newId(): string {
  return crypto.randomUUID();
}
