import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

let cachedOffset: number | null = null;

/** Hora del servidor (corrige relojes desfasados de los dispositivos). Se actualiza cada segundo. */
export function useServerNow(): number {
  const [offset, setOffset] = useState(cachedOffset ?? 0);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (cachedOffset != null) return;
    const t0 = Date.now();
    supabase.rpc('server_now').then(({ data }) => {
      if (!data) return;
      const t1 = Date.now();
      cachedOffset = new Date(data as string).getTime() - (t0 + t1) / 2;
      setOffset(cachedOffset);
    });
  }, []);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  return now + offset;
}
