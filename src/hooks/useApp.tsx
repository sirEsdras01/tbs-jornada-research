import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { supabase } from '../lib/supabase';
import type { AppSettings, Dynamic, InteractionType, Profile, ResearchSession } from '../types/db';
import { todayInTZ } from '../utils/time';
import { useAuth } from './useAuth';
import { useRealtime } from './useRealtime';

interface AppCtx {
  ready: boolean;
  sessions: ResearchSession[];
  dynamics: Dynamic[];
  interactionTypes: InteractionType[];
  staff: Profile[];
  settings: AppSettings | null;
  sessionId: string | null;
  dynamicId: string | null;
  session: ResearchSession | null;
  dynamic: Dynamic | null;
  setSessionId: (id: string) => void;
  setDynamicId: (id: string) => void;
  staffName: (id: string | null | undefined) => string;
  reload: () => Promise<void>;
}

const Ctx = createContext<AppCtx | null>(null);
const SEL_KEY = 'tbs-selection';

export function AppProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  const [ready, setReady] = useState(false);
  const [sessions, setSessions] = useState<ResearchSession[]>([]);
  const [dynamics, setDynamics] = useState<Dynamic[]>([]);
  const [interactionTypes, setTypes] = useState<InteractionType[]>([]);
  const [staff, setStaff] = useState<Profile[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const saved = (() => {
    try { return JSON.parse(sessionStorage.getItem(SEL_KEY) ?? '{}'); } catch { return {}; }
  })();
  const [sessionId, setSessionIdState] = useState<string | null>(saved.sessionId ?? null);
  const [dynamicId, setDynamicIdState] = useState<string | null>(saved.dynamicId ?? null);

  const reload = useCallback(async () => {
    const [s, d, t, st, p] = await Promise.all([
      supabase.from('research_sessions').select('*').order('session_date'),
      supabase.from('dynamics').select('*').order('number'),
      supabase.from('interaction_types').select('*').eq('active', true).order('sort'),
      supabase.from('app_settings').select('*').maybeSingle(),
      supabase.from('profiles').select('id, email, full_name, role, allowed_groups, active'),
    ]);
    const sess = (s.data ?? []) as ResearchSession[];
    const dyns = (d.data ?? []) as Dynamic[];
    setSessions(sess);
    setDynamics(dyns);
    setTypes((t.data ?? []) as InteractionType[]);
    setSettings((st.data as AppSettings) ?? null);
    setStaff((p.data ?? []) as Profile[]);
    // Selección por defecto: la configurada por administración, o la fecha de hoy.
    setSessionIdState((cur) => {
      if (cur && sess.some((x) => x.id === cur)) return cur;
      const fromSettings = (st.data as AppSettings | null)?.active_session_id;
      return fromSettings ?? sess.find((x) => x.session_date === todayInTZ())?.id ?? sess[0]?.id ?? null;
    });
    setDynamicIdState((cur) => {
      if (cur && dyns.some((x) => x.id === cur)) return cur;
      return (st.data as AppSettings | null)?.active_dynamic_id ?? dyns[0]?.id ?? null;
    });
    setReady(true);
  }, []);

  useEffect(() => {
    if (profile?.role) reload();
  }, [profile?.role, reload]);

  useRealtime(['research_sessions', 'app_settings'], () => { if (profile?.role) reload(); }, 60000);

  useEffect(() => {
    sessionStorage.setItem(SEL_KEY, JSON.stringify({ sessionId, dynamicId }));
  }, [sessionId, dynamicId]);

  const value = useMemo<AppCtx>(() => ({
    ready,
    sessions,
    dynamics,
    interactionTypes,
    staff,
    settings,
    sessionId,
    dynamicId,
    session: sessions.find((s) => s.id === sessionId) ?? null,
    dynamic: dynamics.find((d) => d.id === dynamicId) ?? null,
    setSessionId: setSessionIdState,
    setDynamicId: setDynamicIdState,
    staffName: (id) => {
      if (!id) return '—';
      const p = staff.find((x) => x.id === id);
      return p?.full_name || p?.email || 'Usuario';
    },
    reload,
  }), [ready, sessions, dynamics, interactionTypes, staff, settings, sessionId, dynamicId, reload]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useApp fuera de AppProvider');
  return c;
}
