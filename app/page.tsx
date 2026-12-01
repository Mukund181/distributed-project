'use client';
import Link from '@/components/app-link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Play, Radio, RefreshCw, Search, Upload, Video } from 'lucide-react';
import { AppHeader } from '@/components/app-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { WatchStream } from '@/components/watch-stream';
import { errorMessage, listStreams, type StreamRecord } from '@/lib/loop-client';
import { useSession } from '@/lib/use-session';

export default function HomePage() {
  const { session, ready } = useSession();
  const streamId = useSearchParams().get('stream');
  const [streams, setStreams] = useState<StreamRecord[]>([]);
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (streamId) return;
    const controller = new AbortController();
    setLoading(true);
    const refresh = async () => {
      try { const result = await listStreams(controller.signal); setStreams(result.items); setError(''); }
      catch (caught) { if (!controller.signal.aborted) setError(errorMessage(caught)); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), 15000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [revision, streamId]);
  const visible = useMemo(() => streams.filter(stream => {
    if (filter === 'mine') { if (!session || stream.creatorId !== session.user.id) return false; }
    else if (!['live', 'ready'].includes(stream.status)) return false;
    if (filter === 'live' && stream.status !== 'live') return false;
    if (filter === 'videos' && stream.status !== 'ready') return false;
    return [stream.title, stream.description, stream.creatorName ?? ''].join(' ').toLowerCase().includes(query.toLowerCase().trim());
  }), [streams, filter, session, query]);

  return <main className="min-h-screen bg-[#090b0f] text-white"><AppHeader />
    {streamId ? <WatchStream key={streamId} streamId={streamId} /> : <div className="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
      <section className="my-7 rounded-3xl border border-white/10 bg-gradient-to-br from-[#211724] via-[#121722] to-[#142524] px-6 py-10 sm:px-10 sm:py-14">
        <p className="mb-4 text-sm font-semibold uppercase tracking-widest text-[#ffad97]">A little more together</p>
        <h1 className="max-w-2xl text-4xl font-bold leading-tight tracking-tight sm:text-5xl">Good things happen<br />when you show up.</h1>
        <p className="mt-5 max-w-lg text-base leading-7 text-white/65">Go live, share something you love, or find your next favourite creator. Your corner of the internet starts here.</p>
        <div className="mt-7 flex flex-wrap gap-3">
          <Link href="/studio" className="inline-flex items-center gap-2 rounded-full bg-[#ff5d3a] px-5 py-3 font-semibold hover:bg-[#ff775c]"><Radio className="size-5" />Start a stream</Link>
          <Link href="/studio?source=upload" className="inline-flex items-center gap-2 rounded-full border border-white/20 px-5 py-3 font-medium hover:bg-white/5"><Upload className="size-5" />Upload a video</Link>
        </div>
      </section>
      <section aria-label="Browse streams">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4"><h2 className="text-2xl font-bold">Find something good</h2><Button onClick={() => setRevision(value => value + 1)} variant="ghost" disabled={loading}><RefreshCw className={loading ? 'animate-spin' : ''} />Refresh</Button></div>
        <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <Tabs value={filter} onValueChange={value => setFilter(String(value))}><TabsList className="h-11 max-w-full"><TabsTrigger value="all" className="px-3">For you</TabsTrigger><TabsTrigger value="live" className="px-3">Live now</TabsTrigger><TabsTrigger value="videos" className="px-3">Videos</TabsTrigger><TabsTrigger value="mine" className="px-3">My channel</TabsTrigger></TabsList></Tabs>
          <label htmlFor="stream-search" className="flex items-center gap-2 rounded-xl border border-white/15 px-3 sm:w-80"><Search className="size-4 shrink-0 text-white/50" /><Input id="stream-search" aria-label="Search streams" placeholder="Search titles or creators" value={query} onChange={event => setQuery(event.target.value)} className="h-10 border-0 bg-transparent! shadow-none" /></label>
        </div>
        {error ? <div role="alert" className="rounded-2xl border border-red-400/25 bg-red-400/5 p-6"><p className="font-semibold">We couldn’t load the streams.</p><p className="mt-2 text-white/65">{error}</p><Button className="mt-4" onClick={() => setRevision(value => value + 1)}>Try again</Button></div>
          : loading ? <output className="py-16 text-center text-white/60">Loading streams…</output>
          : filter === 'mine' && ready && !session ? <div className="rounded-2xl border border-white/10 p-10 text-center"><h3 className="text-xl font-semibold">Your channel starts with you</h3><p className="mt-2 text-white/60">Sign in to see your streams and uploads.</p><Link href="/account" className="mt-5 inline-flex items-center gap-2 text-[#ffad97]">Sign in or create an account<ArrowRight className="size-4" /></Link></div>
          : !visible.length ? <div className="rounded-2xl border border-dashed border-white/15 px-5 py-14 text-center"><Video className="mx-auto mb-4 size-9 text-white/40" /><h3 className="text-xl font-semibold">{query ? 'No matches yet' : filter === 'live' ? 'Nobody is live right now' : filter === 'mine' ? 'Your first upload is waiting' : filter === 'videos' ? 'No videos published yet' : 'It’s quiet here. Make some noise.'}</h3><p className="mx-auto mt-3 max-w-md leading-7 text-white/60">{query ? 'Try another title or creator name.' : 'When someone starts a stream or publishes a video, it will appear here.'}</p>{query ? <Button onClick={() => setQuery('')} className="mt-5" variant="outline">Clear search</Button> : <Link href="/studio" className="mt-5 inline-flex items-center gap-2 font-medium text-[#ffad97]">Create something<ArrowRight className="size-4" /></Link>}</div>
          : <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{visible.map(stream => <Link key={stream.id} href={'/?stream=' + stream.id} className="group overflow-hidden rounded-2xl border border-white/10 bg-white/[0.025] transition hover:border-white/30">
            <div className="relative grid aspect-video place-items-center bg-gradient-to-br from-[#26202d] to-[#122626]"><Play className="size-10 text-white/70 transition group-hover:scale-110" /><span className={'absolute left-3 top-3 rounded-full px-3 py-1 text-xs font-bold ' + (stream.status === 'live' ? 'bg-[#ff5d3a]' : 'bg-black/50')}>{stream.status === 'live' ? 'LIVE' : stream.status === 'ready' ? 'VIDEO' : stream.status.toUpperCase()}</span></div>
            <div className="p-4"><h3 className="line-clamp-2 font-semibold">{stream.title}</h3><p className="mt-2 text-sm text-white/60">{stream.creatorName || 'Creator'} · {stream.status === 'live' ? stream.viewerCount + ' watching' : new Date(stream.createdAt).toLocaleDateString()}</p></div>
          </Link>)}</div>}
      </section>
    </div>}
  </main>;
}
