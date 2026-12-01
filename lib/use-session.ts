'use client';
import { useEffect, useState } from 'react';
import { getWallet, loadSession, expireSession, type StoredSession } from './loop-client';
export function useSession() {
  const [session, setSession] = useState<StoredSession | null>(null);
  const [ready, setReady] = useState(false);
  const [balance, setBalance] = useState<number | null>(null);
  const [walletLoading, setWalletLoading] = useState(true);
  useEffect(() => {
    let disposed = false;
    const refresh = () => {
      const current = loadSession();
      setSession(current); setReady(true);
      if (!current) { setBalance(null); setWalletLoading(false); return; }
      void getWallet().then(value => { if (!disposed && loadSession()?.user.id === current.user.id) setBalance(value.balanceRupees); }).catch(() => { if (!disposed) setBalance(null); }).finally(() => { if (!disposed) setWalletLoading(false); });
    };
    const storage = (event: StorageEvent) => {
      if (event.key !== 'loop.session') return;
      if (!event.newValue) expireSession(); else refresh();
    };
    refresh();
    const timer = setInterval(refresh, 15000);
    window.addEventListener('focus', refresh);
    window.addEventListener('loop-session', refresh);
    window.addEventListener('storage', storage);
    return () => { disposed = true; clearInterval(timer); window.removeEventListener('focus', refresh); window.removeEventListener('loop-session', refresh); window.removeEventListener('storage', storage); };
  }, []);
  return { session, ready, balance, walletLoading };
}
