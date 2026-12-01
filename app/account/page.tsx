'use client';

import { ArrowLeft, Cast, LockKeyhole, WalletCards } from 'lucide-react';
import Link from '@/components/app-link';
import { type SyntheticEvent, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { errorMessage, login, register, saveSession, signOut } from '@/lib/loop-client';
import { useSession } from '@/lib/use-session';

export default function AccountPage() {
  const { session, ready, balance, walletLoading } = useSession();
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('expired')) {
      setExpired(true); setMode('login');
    }
  }, []);

  async function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const form = new FormData(event.currentTarget);
    const value = (name: string) => {
      const field = form.get(name);
      return typeof field === 'string' ? field : '';
    };
    try {
      const session = mode === 'register'
        ? await register({ name: value('name'), email: value('email'), password: value('password') })
        : await login({ email: value('email'), password: value('password') });
      saveSession(session);
      const next = new URLSearchParams(window.location.search).get('next');
      window.location.href = next?.startsWith('/') && !next.startsWith('//') && !next.includes('\\') ? next : '/';
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  if (!ready) return <main className="min-h-screen p-10 text-center">Loading your account…</main>;
  if (session) return <main className="grid min-h-screen place-items-center bg-[#090b0f] p-5 text-white"><section className="w-full max-w-md rounded-3xl border border-white/10 bg-[#11141a] p-8">
    <Link href="/" className="text-sm text-white/60 hover:text-white">← Back to home</Link>
    <h1 className="mt-7 text-3xl font-bold">Your account</h1><p className="mt-4 text-xl">{session.user.name}</p><p className="mt-1 break-all text-white/60">{session.user.email}</p>
    <div className="my-7 rounded-2xl border border-amber-300/20 bg-amber-300/5 p-5"><p className="text-sm text-amber-200">Super Chat wallet</p><p className="mt-2 text-4xl font-semibold">{walletLoading ? 'Loading…' : balance === null ? 'Unavailable' : '₹' + balance}</p><p className="mt-3 text-sm text-white/55">Your welcome balance is for supporting creators through Super Chats.</p>{!walletLoading && balance === null && <p role="alert" className="mt-3 text-sm text-red-300">We couldn’t reach your wallet. We’ll retry automatically when your connection returns.</p>}</div>
    <Link href="/studio" className="mb-4 block rounded-xl bg-[#ff5d3a] px-4 py-3 text-center font-semibold">Open Creator Studio</Link>
    <Button onClick={signOut} variant="outline" className="h-11 w-full">Sign out</Button>
  </section></main>;
  return (
    <main className="grid min-h-screen place-items-center bg-[#090b0f] p-5 text-white">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(255,93,58,.14),transparent_28%),radial-gradient(circle_at_82%_75%,rgba(109,75,255,.13),transparent_30%)]" />
      <section className="relative w-full max-w-md rounded-3xl border border-white/10 bg-[#11141a]/95 p-7 shadow-2xl shadow-black/50 sm:p-9">
        <Link href="/" className="mb-8 inline-flex items-center gap-2 text-sm text-white/60 hover:text-white"><ArrowLeft className="size-3.5" />Back to home</Link>
        <div className="mb-7 flex items-center gap-3"><span className="grid size-10 place-items-center rounded-2xl bg-[#ff5d3a] shadow-[0_0_28px_rgba(255,93,58,.3)]"><Cast className="size-5" /></span><div><p className="font-bold">Loop</p><p className="text-xs text-white/38">Your place to watch and create</p></div></div>
        <h1 className="text-3xl font-bold tracking-[-0.04em]">{mode === 'register' ? 'Join the live room.' : 'Welcome back.'}</h1>
        <p className="mt-2 text-sm leading-6 text-white/43">{mode === 'register' ? 'Every new account starts with ₹500 for Super Chats.' : 'Your wallet and creator identity are waiting.'}</p>

        {expired && <p role="alert" className="mt-5 text-sm text-amber-200">Your session has ended. Please sign in again.</p>}
        <form className="mt-7 space-y-4" onSubmit={submit}>
          {mode === 'register' && <div><label htmlFor="name" className="block text-xs font-medium text-white/55">Display name</label><Input id="name" name="name" required minLength={2} placeholder="Your name" className="mt-2 h-11 border-white/10 bg-white/5 text-white" /></div>}
          <div><label htmlFor="email" className="block text-xs font-medium text-white/55">Email</label><Input id="email" name="email" required type="email" placeholder="you@example.com" className="mt-2 h-11 border-white/10 bg-white/5 text-white" /></div>
          <div><label htmlFor="password" className="block text-xs font-medium text-white/55">Password</label><Input id="password" name="password" required type="password" minLength={mode === 'register' ? 8 : 1} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} placeholder="Your password" className="mt-2 h-11 border-white/10 bg-white/5 text-white" /></div>
          {error && <p role="alert" className="rounded-xl border border-red-400/15 bg-red-400/8 px-3 py-2 text-xs capitalize text-red-300">{error}</p>}
          <Button type="submit" disabled={busy} className="h-11 w-full rounded-xl bg-[#ff5d3a] font-bold text-white hover:bg-[#ff6b4b]">{busy ? 'Connecting…' : mode === 'register' ? 'Create account + ₹500 wallet' : 'Sign in'}</Button>
        </form>
        <button onClick={() => { setMode(mode === 'register' ? 'login' : 'register'); setError(''); }} className="mt-5 w-full text-center text-xs text-white/45 hover:text-white">{mode === 'register' ? 'Already have an account? Sign in' : 'New here? Create an account'}</button>
        <div className="mt-7 grid grid-cols-2 gap-3 border-t border-white/8 pt-6 text-[11px] text-white/38"><span className="flex items-center gap-2"><WalletCards className="size-3.5 text-[#ffc77f]" />₹500 welcome balance</span><span className="flex items-center gap-2"><LockKeyhole className="size-3.5 text-emerald-400" />Secure account</span></div>
      </section>
    </main>
  );
}
