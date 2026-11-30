import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase, isConfigured } from '../lib/supabase';
import type { GroupCode, Profile } from '../types/db';

interface AuthCtx {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  isAdmin: boolean;
  /** Grupos que el usuario puede consultar/registrar. */
  groups: GroupCode[];
  canGroup: (g: GroupCode | 'AB') => boolean;
  canTakeAttendance: boolean;
  signIn: (email: string, password: string) => Promise<string | null>;
  signOut: () => Promise<void>;
  reloadProfile: () => Promise<void>;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(async (uid: string | undefined) => {
    if (!uid) {
      setProfile(null);
      return;
    }
    const { data } = await supabase.from('profiles').select('*').eq('id', uid).maybeSingle();
    setProfile((data as Profile) ?? null);
  }, []);

  useEffect(() => {
    if (!isConfigured) {
      setLoading(false);
      return;
    }
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      await loadProfile(data.session?.user.id);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s);
      loadProfile(s?.user.id);
    });
    return () => sub.subscription.unsubscribe();
  }, [loadProfile]);

  const value = useMemo<AuthCtx>(() => {
    const role = profile?.active ? profile.role : null;
    const groups: GroupCode[] =
      role === 'admin' ? ['A', 'B'] :
      role === 'facilitador_a' ? ['A'] :
      role === 'instructor_b' ? ['B'] :
      role === 'observador' ? profile!.allowed_groups : [];
    return {
      session,
      profile,
      loading,
      isAdmin: role === 'admin',
      groups,
      canGroup: (g) => (g === 'AB' ? groups.length > 0 : groups.includes(g)),
      canTakeAttendance: role === 'admin' || role === 'facilitador_a' || role === 'instructor_b',
      signIn: async (email, password) => {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        return error ? error.message : null;
      },
      signOut: async () => {
        await supabase.auth.signOut();
        sessionStorage.removeItem('tbs-outbox-v1');
        setProfile(null);
      },
      reloadProfile: () => loadProfile(session?.user.id),
    };
  }, [session, profile, loading, loadProfile]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth fuera de AuthProvider');
  return c;
}
