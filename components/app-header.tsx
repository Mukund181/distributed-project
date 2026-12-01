'use client';
import Link from '@/components/app-link';
import { Cast, Plus, UserRound, WalletCards } from 'lucide-react';
import { useSession } from '@/lib/use-session';
export function AppHeader() {
  const { session, balance } = useSession();
  return <header className="sticky top-0 z-30 border-b border-white/10 bg-[#090b0f]/95 backdrop-blur-xl">
    <div className="mx-auto flex h-18 max-w-7xl items-center gap-4 px-4 sm:px-6">
      <Link href="/" aria-label="Loop home" className="flex items-center gap-3 text-xl font-bold"><span className="grid size-10 place-items-center rounded-2xl bg-[#ff5d3a]"><Cast className="size-5" /></span>Loop</Link>
      <nav aria-label="Main navigation" className="ml-auto flex items-center gap-3 sm:gap-5 text-sm">
        {session && balance !== null && <Link href="/account" aria-label="Open wallet" className="hidden items-center gap-2 text-amber-200 sm:flex"><WalletCards className="size-4" />₹{balance}</Link>}
        <Link href="/studio" className="flex h-10 items-center gap-2 rounded-full bg-white px-4 font-semibold text-black hover:bg-white/85"><Plus className="size-4" />Create</Link>
        <Link href="/account" className="flex items-center gap-2 rounded-full px-2 py-2 text-white/80 hover:text-white"><UserRound className="size-5" /><span className="max-w-24 truncate">{session?.user.name ?? 'Sign in'}</span></Link>
      </nav>
    </div>
  </header>;
}
