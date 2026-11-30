import { useEffect, useRef } from 'react';
import { supabase, isConfigured } from '../lib/supabase';

/**
 * Se suscribe a cambios de una o varias tablas (Supabase Realtime respeta RLS)
 * y llama a onChange (con un pequeño retardo para agrupar ráfagas).
 * Además hace un sondeo de respaldo cada `pollMs` por si el canal se cae.
 */
export function useRealtime(tables: string[], onChange: () => void, pollMs = 30000) {
  const cb = useRef(onChange);
  cb.current = onChange;
  const key = tables.join(',');

  useEffect(() => {
    if (!isConfigured) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const fire = () => {
      clearTimeout(timer);
      timer = setTimeout(() => cb.current(), 300);
    };
    const channel = supabase.channel(`rt-${key}-${Math.random().toString(36).slice(2)}`);
    for (const t of key.split(',')) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table: t }, fire);
    }
    channel.subscribe();
    const poll = setInterval(() => cb.current(), pollMs);
    const onFocus = () => cb.current();
    window.addEventListener('focus', onFocus);
    return () => {
      clearTimeout(timer);
      clearInterval(poll);
      window.removeEventListener('focus', onFocus);
      supabase.removeChannel(channel);
    };
  }, [key, pollMs]);
}
