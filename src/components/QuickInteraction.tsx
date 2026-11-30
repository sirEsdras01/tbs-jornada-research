import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { useApp } from '../hooks/useApp';
import { useAuth } from '../hooks/useAuth';
import { fetchRoster, type RosterEntry } from '../services/roster';
import type { GroupCode } from '../types/db';
import { InteractionForm } from './InteractionForm';
import { Modal, Segmented, Spinner } from './ui';

interface QuickCtx {
  openInteraction: (group?: GroupCode) => void;
  lastSavedAt: number;
}
const Ctx = createContext<QuickCtx>({ openInteraction: () => {}, lastSavedAt: 0 });
export const useQuickInteraction = () => useContext(Ctx);

/** Registro rápido de interacciones disponible desde cualquier pantalla. */
export function QuickInteractionProvider({ children }: { children: ReactNode }) {
  const { groups } = useAuth();
  const { sessionId, dynamicId, session, dynamic } = useApp();
  const [open, setOpen] = useState(false);
  const [group, setGroup] = useState<GroupCode | null>(null);
  const [roster, setRoster] = useState<RosterEntry[] | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState(0);

  const openInteraction = useCallback((g?: GroupCode) => {
    setGroup(g ?? (groups.length === 1 ? groups[0] : null));
    setOpen(true);
  }, [groups]);

  useEffect(() => {
    if (!open) return;
    setRoster(null);
    fetchRoster(sessionId, dynamicId).then(setRoster).catch(() => setRoster([]));
  }, [open, sessionId, dynamicId]);

  return (
    <Ctx.Provider value={{ openInteraction, lastSavedAt }}>
      {children}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={<span>Nueva interacción <span className="font-normal text-neutral-500">· {session?.label ?? 'sin sesión'} · Dinámica {dynamic?.number ?? '—'}</span></span>}
      >
        {groups.length > 1 && (
          <div className="mb-4">
            <Segmented
              value={group}
              onChange={setGroup}
              options={groups.map((g) => ({ value: g, label: `Grupo ${g}`, tone: g === 'A' ? 'border-blue-600 bg-blue-600 text-white' : 'border-emerald-600 bg-emerald-600 text-white' }))}
            />
          </div>
        )}
        {!groups.length && <p className="text-sm text-neutral-600">Tu usuario no tiene grupos autorizados.</p>}
        {group && (roster ? (
          <InteractionForm key={group} group={group} roster={roster} onSaved={() => setLastSavedAt(Date.now())} />
        ) : <Spinner />)}
        {!group && groups.length > 1 && <p className="text-sm text-neutral-500">Selecciona el grupo para registrar.</p>}
      </Modal>
    </Ctx.Provider>
  );
}
