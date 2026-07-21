import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, tokenStore } from '../api/client';

type User = { id: string; email: string };
type AuthResponse = { accessToken: string; user: User; vaultInitialized: boolean };
type AuthContextValue = {
  user: User | null; vaultInitialized: boolean; loading: boolean;
  login(email: string, password: string): Promise<void>;
  register(email: string, password: string): Promise<void>;
  logout(): Promise<void>;
  markVaultInitialized(): void;
};
const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [vaultInitialized, setVaultInitialized] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api<AuthResponse>('/auth/refresh', { method: 'POST' }, false)
      .then((data) => { tokenStore.set(data.accessToken); setUser(data.user); setVaultInitialized(data.vaultInitialized); })
      .catch(() => tokenStore.set(null))
      .finally(() => setLoading(false));
  }, []);

  async function authenticate(path: '/auth/login' | '/auth/register', email: string, password: string) {
    const data = await api<AuthResponse>(path, { method: 'POST', body: JSON.stringify({ email, password }) }, false);
    tokenStore.set(data.accessToken); setUser(data.user); setVaultInitialized(data.vaultInitialized);
  }
  async function logout() { await api<void>('/auth/logout', { method: 'POST' }).catch(() => undefined); tokenStore.set(null); setUser(null); setVaultInitialized(false); }
  const value = useMemo(() => ({ user, vaultInitialized, loading, login: (e:string,p:string)=>authenticate('/auth/login',e,p), register:(e:string,p:string)=>authenticate('/auth/register',e,p), logout, markVaultInitialized:()=>setVaultInitialized(true) }), [user, vaultInitialized, loading]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
export function useAuth() { const value = useContext(AuthContext); if (!value) throw new Error('useAuth must be used inside AuthProvider'); return value; }
