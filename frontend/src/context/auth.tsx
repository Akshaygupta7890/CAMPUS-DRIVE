import { useQueryClient } from '@tanstack/react-query';
import { createContext, ReactNode, useContext, useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { api, getSession, Session, setSession } from '../services/api';

const Ctx = createContext<{ session: Session | null; logout: () => Promise<void> }>(null!);
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, set] = useState(getSession);
  const qc = useQueryClient();
  useEffect(() => {
    const sync = () => { set(getSession()); if (!getSession()) qc.clear(); };
    window.addEventListener('session', sync); window.addEventListener('storage', sync);
    return () => { window.removeEventListener('session', sync); window.removeEventListener('storage', sync); };
  }, [qc]);
  const logout = async () => { await api('/api/auth/logout', { method: 'POST' }).catch(() => {}); setSession(null); };
  return <Ctx.Provider value={{ session, logout }}>{children}</Ctx.Provider>;
}
export const useAuth = () => useContext(Ctx);
export function Protected({ children }: { children: ReactNode }) {
  const { session } = useAuth(); const loc = useLocation();
  return session ? <>{children}</> : <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
}
