import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase, must } from './supabase';

export interface Staff { role: string; permissions: string[] }
interface Auth {
  loading: boolean;
  session: Session | null;
  staff: Staff | null;
  error: string;
  can: (permission: string) => boolean;
}
const AuthContext = createContext<Auth>({ loading: true, session: null, staff: null, error: '', can: () => false });
export const useAuth = () => useContext(AuthContext);

export const ROLE_LABELS: Record<string, string> = {
  owner: 'Owner', super_admin: 'Super Admin', movie_manager: 'Movie Manager', cinema_manager: 'Cinema Manager',
  ticket_manager: 'Ticket Manager', support_manager: 'Support Manager', gate_staff: 'Gate Staff',
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [staff, setStaff] = useState<{ for: string; value: Staff | null; error: string } | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id;
  useEffect(() => {
    if (!userId) return;
    let live = true;
    const load = () => supabase.rpc('staff_me').then((r) => {
      if (!live) return;
      try { setStaff({ for: userId, value: must(r) as Staff | null, error: '' }); }
      catch (e) { setStaff((s) => (s?.value ? s : { for: userId, value: null, error: (e as Error).message })); }
    });
    load();
    // A disabled or re-assigned account is noticed when the tab comes back into view.
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    return () => { live = false; window.removeEventListener('focus', onFocus); };
  }, [userId]);

  const mine = staff && staff.for === userId ? staff : null;
  const value: Auth = {
    loading: session === undefined || Boolean(session && !mine),
    session: session ?? null,
    staff: mine?.value ?? null,
    error: mine?.error ?? '',
    can: (p) => mine?.value?.permissions.includes(p) ?? false,
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
