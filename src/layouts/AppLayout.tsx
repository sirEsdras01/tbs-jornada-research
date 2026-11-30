import { useState, type ComponentType } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  AlertTriangle, ClipboardCheck, CloudOff, Download, FileText, Home, ListChecks, LogOut, Menu, NotebookPen,
  Plus, RefreshCw, ScrollText, Settings, ShieldCheck, Shuffle, Users, Activity,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useApp } from '../hooks/useApp';
import { useOutbox } from '../hooks/useOutbox';
import { useQuickInteraction } from '../components/QuickInteraction';
import { Button, Modal, cx, useFeedback } from '../components/ui';
import { ROLE_LABELS } from '../lib/constants';
import { fmtDate } from '../utils/time';

type Item = { to: string; label: string; icon: ComponentType<{ className?: string }> };
const NAV: Item[] = [
  { to: '/', label: 'Inicio', icon: Home },
  { to: '/asistencia', label: 'Asistencia', icon: ClipboardCheck },
  { to: '/participantes', label: 'Participantes', icon: Users },
  { to: '/grupos', label: 'Grupos', icon: Shuffle },
  { to: '/bitacoras', label: 'Bitácoras', icon: NotebookPen },
  { to: '/seguimiento', label: 'Seguimiento', icon: Activity },
  { to: '/guiones', label: 'Guiones', icon: ScrollText },
  { to: '/protocolos', label: 'Protocolos', icon: ShieldCheck },
  { to: '/incidencias', label: 'Incidencias', icon: AlertTriangle },
  { to: '/cuestionarios', label: 'Cuestionarios', icon: ListChecks },
  { to: '/resumenes', label: 'Resúmenes', icon: FileText },
  { to: '/exportaciones', label: 'Exportaciones', icon: Download },
  { to: '/configuracion', label: 'Configuración', icon: Settings },
];

function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-neutral-900 text-[10px] font-bold tracking-tight text-white">TBS</div>
      <div className="leading-tight">
        <p className="text-sm font-semibold text-neutral-900">The Big Science</p>
        <p className="text-[11px] text-neutral-500">Jornada Research Manager</p>
      </div>
    </div>
  );
}

function SessionSelectors({ compact }: { compact?: boolean }) {
  const { sessions, dynamics, sessionId, dynamicId, setSessionId, setDynamicId, settings } = useApp();
  const cls = 'h-9 rounded-lg border border-neutral-300 bg-white px-2 text-sm focus:border-neutral-900 focus:outline-none';
  return (
    <div className={cx('flex gap-2', compact && 'w-full')}>
      <select aria-label="Sesión" className={cx(cls, compact && 'flex-1')} value={sessionId ?? ''} onChange={(e) => setSessionId(e.target.value)}>
        {sessions.map((s) => (
          <option key={s.id} value={s.id}>
            {fmtDate(s.session_date)}{s.id === settings?.active_session_id ? ' • activa' : ''}
          </option>
        ))}
      </select>
      <select aria-label="Dinámica" className={cx(cls, compact && 'w-32')} value={dynamicId ?? ''} onChange={(e) => setDynamicId(e.target.value)}>
        {dynamics.map((d) => <option key={d.id} value={d.id}>Dinámica {d.number}</option>)}
      </select>
    </div>
  );
}

function PendingSyncBanner() {
  const { items, flush } = useOutbox();
  const { toast } = useFeedback();
  const [busy, setBusy] = useState(false);
  if (!items.length) return null;
  return (
    <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2">
        <CloudOff className="h-4 w-4" />
        <span><b>{items.length}</b> registro(s) pendiente(s) de sincronización. No cierres esta pestaña.</span>
        <Button size="sm" variant="secondary" loading={busy} icon={<RefreshCw className="h-3.5 w-3.5" />} className="ml-auto" onClick={async () => {
          setBusy(true);
          const r = await flush();
          setBusy(false);
          toast(r.failed ? `Sincronizados ${r.sent}; ${r.failed} siguen pendientes` : `Sincronizados ${r.sent}`, r.failed ? 'warn' : 'success');
        }}>Reintentar</Button>
      </div>
    </div>
  );
}

export function AppLayout() {
  const { profile, signOut, groups } = useAuth();
  const { openInteraction } = useQuickInteraction();
  const [moreOpen, setMoreOpen] = useState(false);
  const loc = useLocation();
  const canLog = groups.length > 0;

  const linkCls = ({ isActive }: { isActive: boolean }) =>
    cx('flex items-center gap-3 rounded-lg px-3 py-2 text-sm', isActive ? 'bg-neutral-900 text-white' : 'text-neutral-700 hover:bg-neutral-100');

  return (
    <div className="min-h-dvh bg-neutral-50/60">
      {/* Barra lateral (escritorio) */}
      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col border-r border-neutral-200 bg-white lg:flex">
        <div className="px-4 py-4"><Brand /></div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3">
          {NAV.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end={to === '/'} className={linkCls}>
              <Icon className="h-4 w-4" /> {label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-neutral-100 p-3">
          <p className="truncate text-sm font-medium">{profile?.full_name || profile?.email}</p>
          <p className="text-xs text-neutral-500">{profile?.role ? ROLE_LABELS[profile.role] : ''}</p>
          <button type="button" onClick={signOut} className="mt-2 flex items-center gap-2 text-xs text-neutral-500 hover:text-neutral-900">
            <LogOut className="h-3.5 w-3.5" /> Cerrar sesión
          </button>
        </div>
      </aside>

      <div className="lg:pl-60">
        <header className="sticky top-0 z-30 border-b border-neutral-200 bg-white/95 backdrop-blur">
          <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5">
            <div className="lg:hidden"><Brand /></div>
            <div className="ml-auto hidden sm:block"><SessionSelectors /></div>
            {canLog && (
              <Button className="hidden lg:inline-flex" icon={<Plus className="h-4 w-4" />} onClick={() => openInteraction()}>
                Nueva interacción
              </Button>
            )}
          </div>
          <div className="px-4 pb-2.5 sm:hidden"><SessionSelectors compact /></div>
        </header>
        <PendingSyncBanner />
        <main key={loc.pathname} className="mx-auto max-w-6xl px-4 pb-28 pt-5 lg:pb-10">
          <Outlet />
        </main>
      </div>

      {/* Barra inferior (móvil) */}
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-neutral-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
        {[NAV[0], NAV[1]].map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => cx('flex flex-col items-center gap-0.5 py-2 text-[11px]', isActive ? 'text-neutral-900' : 'text-neutral-500')}>
            <Icon className="h-5 w-5" /> {label}
          </NavLink>
        ))}
        <button type="button" disabled={!canLog} onClick={() => openInteraction()} className="flex flex-col items-center gap-0.5 py-1.5 text-[11px] text-neutral-900 disabled:opacity-40">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-neutral-900 text-white"><Plus className="h-5 w-5" /></span>
          Interacción
        </button>
        <NavLink to="/incidencias" className={({ isActive }) => cx('flex flex-col items-center gap-0.5 py-2 text-[11px]', isActive ? 'text-neutral-900' : 'text-neutral-500')}>
          <AlertTriangle className="h-5 w-5" /> Incidencias
        </NavLink>
        <button type="button" onClick={() => setMoreOpen(true)} className="flex flex-col items-center gap-0.5 py-2 text-[11px] text-neutral-500">
          <Menu className="h-5 w-5" /> Más
        </button>
      </nav>

      <Modal open={moreOpen} onClose={() => setMoreOpen(false)} title="Menú">
        <div className="grid grid-cols-2 gap-2">
          {NAV.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end={to === '/'} onClick={() => setMoreOpen(false)} className={({ isActive }) => cx('flex min-h-14 items-center gap-3 rounded-xl border px-3 text-sm', isActive ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-200')}>
              <Icon className="h-5 w-5" /> {label}
            </NavLink>
          ))}
        </div>
        <div className="mt-4 flex items-center justify-between rounded-xl bg-neutral-50 px-3 py-3">
          <div>
            <p className="text-sm font-medium">{profile?.full_name || profile?.email}</p>
            <p className="text-xs text-neutral-500">{profile?.role ? ROLE_LABELS[profile.role] : ''}</p>
          </div>
          <Button variant="secondary" size="sm" icon={<LogOut className="h-4 w-4" />} onClick={signOut}>Salir</Button>
        </div>
      </Modal>
    </div>
  );
}
