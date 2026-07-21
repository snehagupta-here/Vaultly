import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
const ACTIVITY_EVENTS: Array<keyof WindowEventMap> = ['mousedown','keydown','touchstart','scroll'];
type Value = { vaultKey: CryptoKey | null; unlocked: boolean; autoLockMinutes: number; unlock(key: CryptoKey): void; lock(): void; setAutoLockMinutes(minutes: number): void; };
const Context = createContext<Value | null>(null);
export function VaultSessionProvider({ children }: { children: ReactNode }) {
  const [vaultKey, setVaultKey] = useState<CryptoKey | null>(null);
  const [autoLockMinutes, setAutoLockMinutes] = useState(5);
  const timer = useRef<number | null>(null);
  const clear = useCallback(() => { if (timer.current !== null) window.clearTimeout(timer.current); timer.current = null; }, []);
  const lock = useCallback(() => { clear(); setVaultKey(null); }, [clear]);
  const unlock = useCallback((key: CryptoKey) => setVaultKey(key), []);
  useEffect(() => {
    if (!vaultKey) { clear(); return; }
    const reset = () => { clear(); timer.current = window.setTimeout(lock, autoLockMinutes * 60_000); };
    ACTIVITY_EVENTS.forEach((name) => window.addEventListener(name, reset, { passive: true })); reset();
    return () => { ACTIVITY_EVENTS.forEach((name) => window.removeEventListener(name, reset)); clear(); };
  }, [autoLockMinutes, clear, lock, vaultKey]);
  const value = useMemo(() => ({ vaultKey, unlocked: Boolean(vaultKey), autoLockMinutes, unlock, lock, setAutoLockMinutes }), [autoLockMinutes, lock, unlock, vaultKey]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useVaultSession() { const value = useContext(Context); if (!value) throw new Error('useVaultSession must be used in provider'); return value; }
