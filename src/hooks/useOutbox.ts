import { useEffect, useState } from 'react';
import { flushOutbox, outbox, type OutboxItem } from '../lib/outbox';

/** Estado de la cola de sincronización + reintentos automáticos. */
export function useOutbox() {
  const [items, setItems] = useState<OutboxItem[]>(outbox.list());

  useEffect(() => {
    const unsub = outbox.subscribe(setItems);
    const retry = () => {
      if (outbox.list().length) flushOutbox();
    };
    window.addEventListener('online', retry);
    const id = setInterval(retry, 20000);
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (outbox.list().length) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      unsub();
      window.removeEventListener('online', retry);
      window.removeEventListener('beforeunload', beforeUnload);
      clearInterval(id);
    };
  }, []);

  return { items, flush: flushOutbox };
}
