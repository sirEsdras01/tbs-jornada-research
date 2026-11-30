// Cola temporal de registros pendientes de sincronización.
// Se guarda en sessionStorage (se borra al cerrar la pestaña): no se acumula
// información de menores de forma persistente en dispositivos compartidos.
// Cada elemento lleva un identificador de idempotencia, así que reintentar no duplica.
import { supabase, isNetworkError } from './supabase';

export type OutboxKind = 'interaction' | 'incident' | 'attendance' | 'followup';
export interface OutboxItem {
  id: string;
  kind: OutboxKind;
  label: string;
  payload: Record<string, unknown>;
  attempts: number;
  lastError: string | null;
  createdAt: string;
}

const KEY = 'tbs-outbox-v1';
type Listener = (items: OutboxItem[]) => void;
const listeners = new Set<Listener>();

function read(): OutboxItem[] {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? '[]');
  } catch {
    return [];
  }
}
function write(items: OutboxItem[]) {
  sessionStorage.setItem(KEY, JSON.stringify(items));
  listeners.forEach((l) => l(items));
}

export const outbox = {
  list: read,
  subscribe(l: Listener) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  enqueue(item: Omit<OutboxItem, 'attempts' | 'lastError' | 'createdAt'>) {
    const items = read().filter((i) => i.id !== item.id);
    items.push({ ...item, attempts: 0, lastError: null, createdAt: new Date().toISOString() });
    write(items);
  },
  remove(id: string) {
    write(read().filter((i) => i.id !== id));
  },
  clear() {
    write([]);
  },
};

/** Envía un elemento a Supabase. Lanza el error si falla. */
export async function sendItem(kind: OutboxKind, payload: Record<string, unknown>): Promise<void> {
  if (kind === 'interaction') {
    const { error } = await supabase.rpc('log_interaction', { p: payload });
    if (error) throw error;
  } else if (kind === 'incident') {
    const { error } = await supabase.rpc('save_incident', { p: payload });
    if (error) throw error;
  } else if (kind === 'attendance') {
    const { error } = await supabase.from('attendance').upsert(payload, { onConflict: 'participant_id,session_id' });
    if (error) throw error;
  } else if (kind === 'followup') {
    const { error } = await supabase.from('participant_followups').upsert(payload, { onConflict: 'participant_id,session_id,dynamic_id' });
    if (error) throw error;
  }
}

/**
 * Guarda con confirmación real del servidor. Si la red falla, deja el registro en la
 * cola temporal y devuelve 'queued'. Errores de validación/permisos se propagan.
 */
export async function saveOrQueue(id: string, kind: OutboxKind, label: string, payload: Record<string, unknown>): Promise<'saved' | 'queued'> {
  try {
    await sendItem(kind, payload);
    outbox.remove(id);
    return 'saved';
  } catch (err) {
    if (isNetworkError(err)) {
      outbox.enqueue({ id, kind, label, payload });
      return 'queued';
    }
    throw err;
  }
}

let flushing = false;
export async function flushOutbox(): Promise<{ sent: number; failed: number }> {
  if (flushing) return { sent: 0, failed: 0 };
  flushing = true;
  let sent = 0;
  let failed = 0;
  try {
    for (const item of read()) {
      try {
        await sendItem(item.kind, item.payload);
        outbox.remove(item.id);
        sent++;
      } catch (err) {
        failed++;
        const items = read().map((i) =>
          i.id === item.id ? { ...i, attempts: i.attempts + 1, lastError: (err as Error).message ?? String(err) } : i,
        );
        write(items);
        if (isNetworkError(err)) break;
      }
    }
  } finally {
    flushing = false;
  }
  return { sent, failed };
}
