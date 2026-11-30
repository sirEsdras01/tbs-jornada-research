import { useMemo, useState } from 'react';
import { Check, Search } from 'lucide-react';
import type { RosterEntry } from '../services/roster';
import { PRESENT_STATUSES } from '../lib/constants';
import { cx } from './ui';

export function shortName(full: string) {
  const parts = full.trim().split(/\s+/);
  if (parts.length <= 1) return full;
  return `${parts[0]} ${parts[1][0]}.`;
}

/** Selector táctil de participantes (uno o varios). Presentes primero. */
export function ParticipantPicker({
  roster, selected, onChange, multiple = true, accent = 'neutral',
}: {
  roster: RosterEntry[];
  selected: string[];
  onChange: (ids: string[]) => void;
  multiple?: boolean;
  accent?: 'A' | 'B' | 'neutral';
}) {
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    return roster
      .filter((r) => !term || r.p.code.toLowerCase().includes(term) || r.name.toLowerCase().includes(term))
      .sort((a, b) => {
        const pa = a.attendance && PRESENT_STATUSES.includes(a.attendance.status) ? 0 : 1;
        const pb = b.attendance && PRESENT_STATUSES.includes(b.attendance.status) ? 0 : 1;
        return pa - pb || a.p.code.localeCompare(b.p.code);
      });
  }, [roster, q]);

  const on = accent === 'A' ? 'border-blue-600 bg-blue-600 text-white' : accent === 'B' ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-neutral-900 bg-neutral-900 text-white';

  const toggle = (id: string) => {
    if (!multiple) return onChange(selected[0] === id ? [] : [id]);
    onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  };

  return (
    <div>
      {roster.length > 10 && (
        <div className="relative mb-2">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar por nombre o P00…"
            className="h-10 w-full rounded-lg border border-neutral-300 pl-9 pr-3 text-base sm:text-sm focus:border-neutral-900 focus:outline-none"
          />
        </div>
      )}
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
        {list.map((r) => {
          const isOn = selected.includes(r.p.id);
          const present = r.attendance && PRESENT_STATUSES.includes(r.attendance.status);
          return (
            <button
              key={r.p.id}
              type="button"
              onClick={() => toggle(r.p.id)}
              className={cx('flex min-h-12 items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-sm', isOn ? on : 'border-neutral-300 bg-white hover:bg-neutral-50')}
            >
              <span className={cx('font-mono text-xs font-semibold', isOn ? 'text-white' : 'text-neutral-500')}>{r.p.code}</span>
              <span className="min-w-0 flex-1 truncate">{shortName(r.name)}</span>
              {isOn ? <Check className="h-4 w-4 shrink-0" /> : present ? <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" title="Presente" /> : null}
            </button>
          );
        })}
      </div>
      {!list.length && <p className="py-3 text-sm text-neutral-500">No hay participantes asignados a este grupo en la sesión y dinámica seleccionadas.</p>}
    </div>
  );
}
