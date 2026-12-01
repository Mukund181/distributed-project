'use client';
import Link from '@/components/app-link';
import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { ArrowLeft, Radio, Send, Share2, Sparkles } from 'lucide-react';
import type { Socket } from 'socket.io-client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { connectRealtime, errorMessage, getStream, loadSession, socketRequest, type StreamRecord } from '@/lib/loop-client';
import { useSession } from '@/lib/use-session';
import { createIceQueue } from '@/lib/rtc';

type Message = { id: string; displayName: string; content: string; kind: string; amountRupees?: number; lamportTimestamp: number };

export function WatchStream({ streamId }: { streamId: string }) {
  const { session, balance } = useSession();
  const [stream, setStream] = useState<StreamRecord | null>(null);
  const [loadError, setLoadError] = useState('');
  const [chatError, setChatError] = useState('');
  const [mediaError, setMediaError] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [connected, setConnected] = useState(false);
  const [remoteActive, setRemoteActive] = useState(false);
  const [message, setMessage] = useState('');
  const [superChat, setSuperChat] = useState(false);
  const [amount, setAmount] = useState(50);
  const [sending, setSending] = useState(false);
  const [shareStatus, setShareStatus] = useState('');
  const [revision, setRevision] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const rtcConfig = useRef<RTCConfiguration>({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
  const socketRef = useRef<Socket | null>(null);
  const clock = useRef(0);
  const chatBottom = useRef<HTMLDivElement>(null);
  const paymentRetry = useRef<{ signature: string; key: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const refresh = async () => {
      try {
        const latest = await getStream(streamId, controller.signal);
        if (latest.rtcConfiguration) rtcConfig.current = latest.rtcConfiguration;
        setStream(latest); setLoadError('');
      }
      catch (error) { if (!controller.signal.aborted) setLoadError(errorMessage(error)); }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), 10000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [streamId, revision]);

  const roomId = stream?.roomId;
  const live = stream?.status === 'live';
  const playable = live || stream?.status === 'ready';
  useEffect(() => {
    if (!roomId || !playable) return;
    let disposed = false;
    const current = loadSession();
    const socket = connectRealtime(current?.token);
    socketRef.current = socket;
    const peers = new Map<string, { peer: RTCPeerConnection; ice: ReturnType<typeof createIceQueue> }>();
    const fail = (error: unknown) => { if (!disposed) setMediaError(errorMessage(error)); };
    const getPeer = (id: string) => {
      const existing = peers.get(id);
      if (existing) return existing;
      const peer = new RTCPeerConnection(rtcConfig.current);
      const ice = createIceQueue(peer);
      peers.set(id, { peer, ice });
      peer.onicecandidate = event => { if (event.candidate) socket.emit('webrtc:ice', { targetSocketId: id, roomId, data: event.candidate.toJSON() }); };
      peer.ontrack = event => {
        if (disposed || !videoRef.current) return;
        videoRef.current.srcObject = event.streams[0] ?? new MediaStream([event.track]);
        setMediaError('');
        void videoRef.current.play().catch(() => { /* Native controls let the viewer start playback. */ });
      };
      peer.onconnectionstatechange = () => {
        if (peer.connectionState === 'failed') fail(new Error('The live video connection failed. Try reconnecting.'));
      };
      return { peer, ice };
    };
    const receive = (item: Message) => {
      clock.current = Math.max(clock.current, item.lamportTimestamp);
      setMessages(values => values.some(value => value.id === item.id) ? values : [...values, item].slice(-100));
    };
    socket.on('connect', () => {
      peers.forEach(({ peer }) => peer.close()); peers.clear();
      setRemoteActive(false);
      if (videoRef.current && live) videoRef.current.srcObject = null;
      void socketRequest<{ history: Message[] }>(socket, 'room:join', { roomId, displayName: current?.user.name ?? 'Guest viewer' }).then(result => {
        if (disposed) return;
        setConnected(true); setChatError('');
        setMessages(values => {
          const combined = new Map([...result.history, ...values].map(item => [item.id, item]));
          return [...combined.values()].sort((a, b) => a.lamportTimestamp - b.lamportTimestamp).slice(-100);
        });
        for (const item of result.history) clock.current = Math.max(clock.current, item.lamportTimestamp);
      }).catch(error => { if (!disposed) setChatError(errorMessage(error)); });
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', () => { setConnected(false); setChatError('Chat is unavailable. Reconnecting…'); });
    socket.on('chat:message', receive);
    socket.on('webrtc:offer', ({ fromSocketId, data }: { fromSocketId: string; data: RTCSessionDescriptionInit }) => {
      void (async () => {
        const { peer, ice } = getPeer(fromSocketId);
        await peer.setRemoteDescription(data); await ice.flush();
        await peer.setLocalDescription(await peer.createAnswer());
        socket.emit('webrtc:answer', { targetSocketId: fromSocketId, roomId, data: peer.localDescription });
      })().catch(fail);
    });
    socket.on('webrtc:ice', ({ fromSocketId, data }: { fromSocketId: string; data: RTCIceCandidateInit }) => { void getPeer(fromSocketId).ice.add(data).catch(fail); });
    socket.on('presence:left', ({ socketId }: { socketId: string }) => {
      if (peers.has(socketId)) { peers.get(socketId)?.peer.close(); peers.delete(socketId); setRemoteActive(false); }
    });
    return () => { disposed = true; socket.disconnect(); socketRef.current = null; peers.forEach(({ peer }) => peer.close()); setConnected(false); setRemoteActive(false); };
  }, [roomId, playable, live, revision]);
  useEffect(() => { chatBottom.current?.scrollIntoView({ block: 'nearest' }); }, [messages]);

  async function send(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session || !stream || !socketRef.current || !message.trim() || sending) return;
    setSending(true); setChatError('');
    try {
      const content = message.trim();
      const payload = { roomId: stream.roomId, displayName: session.user.name, content, remoteLamport: clock.current, vectorClock: {} };
      if (superChat) {
        if (balance === null) throw new Error('Cannot read your wallet balance. Open your account and try again.');
        if (amount > balance) throw new Error('insufficient_balance');
        const signature = JSON.stringify([stream.id, content, amount]);
        if (paymentRetry.current?.signature !== signature) paymentRetry.current = { signature, key: crypto.randomUUID() };
        await socketRequest(socketRef.current, 'chat:superchat', { ...payload, streamerId: stream.creatorId, amountRupees: amount, idempotencyKey: paymentRetry.current.key });
        paymentRetry.current = null;
        window.dispatchEvent(new Event('loop-session'));
      } else await socketRequest(socketRef.current, 'chat:message', payload);
      setMessage(''); setSuperChat(false);
    } catch (error) { setChatError(errorMessage(error)); }
    finally { setSending(false); }
  }
  async function share() {
    const url = window.location.origin + '/?stream=' + streamId;
    try { await navigator.clipboard.writeText(url); setShareStatus('Link copied'); }
    catch { setShareStatus('Copy this link: ' + url); }
  }

  if (loadError) return <section className="mx-auto max-w-3xl p-8"><p role="alert">{loadError}</p><Button className="my-4" onClick={() => setRevision(value => value + 1)}>Try again</Button><p><Link href="/" className="underline">Browse streams</Link></p></section>;
  if (!stream) return <output className="p-10 text-center">Loading stream…</output>;
  return <div className="mx-auto max-w-7xl p-4 sm:p-6">
    <Link href="/" className="mb-5 inline-flex items-center gap-2 text-sm text-white/60 hover:text-white"><ArrowLeft className="size-4" />Browse streams</Link>
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <section className="min-w-0">
        <div className="relative aspect-video overflow-hidden rounded-2xl border border-white/10 bg-black">
          <video ref={videoRef} src={stream.status === 'ready' ? stream.playbackUrl : undefined} autoPlay={live} muted={live} playsInline controls aria-label="Stream video" onPlaying={() => setRemoteActive(true)} onError={() => setMediaError('This video could not be played. Try reconnecting.')} className={'h-full w-full object-contain ' + (!remoteActive && stream.status !== 'ready' ? 'invisible' : '')}><track kind="captions" src="/captions-empty.vtt" srcLang="en" label="English" /></video>
          {!remoteActive && stream.status !== 'ready' && <div className="absolute inset-0 grid place-items-center p-6 text-center"><div><Radio className="mx-auto mb-4 size-8 text-[#ffad97]" /><h2 className="text-xl font-semibold">{live ? 'Waiting for the creator’s video' : stream.status === 'ended' ? 'This stream has ended' : 'This video isn’t ready yet'}</h2><p className="mt-3 text-sm text-white/60">{live ? 'Video appears when the creator connects. Playback starts muted.' : 'Browse the home page for more to watch.'}</p>{live && <Button className="mt-4" onClick={() => setRevision(value => value + 1)}>Reconnect</Button>}</div></div>}
        </div>
        {mediaError && <p role="alert" className="mt-3 text-red-300">{mediaError}</p>}
        {remoteActive && <p className="mt-2 text-sm text-white/50">Use the player’s volume control to turn sound on.</p>}
        <div className="mt-5 flex flex-wrap items-start justify-between gap-4"><div><p className="mb-2 text-sm text-[#ffad97]">{live ? 'LIVE · ' + stream.viewerCount + ' watching' : stream.status === 'ready' ? 'VIDEO' : 'OFFLINE'}</p><h1 className="text-2xl font-bold">{stream.title}</h1><p className="mt-2 text-white/60">{stream.creatorName || 'Creator'}</p></div><Button variant="outline" onClick={() => void share()}><Share2 />Share</Button></div>
        {shareStatus && <output className="mt-3 break-all text-sm text-emerald-300">{shareStatus}</output>}
        {stream.description && <p className="mt-5 whitespace-pre-wrap rounded-2xl bg-white/5 p-5 leading-7 text-white/70">{stream.description}</p>}
      </section>
      <aside className="flex h-[580px] min-w-0 flex-col rounded-2xl border border-white/10 bg-white/[0.025]">
        <div className="border-b border-white/10 p-4"><h2 className="font-semibold">Chat</h2><p className="mt-1 text-sm text-white/50">{!playable ? 'Chat closed' : connected ? 'Connected' : 'Connecting…'}</p></div>
        <div role="log" aria-label="Stream chat" aria-live="polite" className="flex-1 space-y-3 overflow-y-auto p-4">{!messages.length && <p className="text-sm text-white/45">No messages yet. Say hello.</p>}{messages.map(item => <div key={item.id} className={'break-words rounded-xl p-3 text-sm ' + (item.kind === 'superchat' ? 'border border-amber-300/25 bg-amber-300/10' : 'bg-white/5')}><p className="mb-1 font-semibold text-white/60">{item.displayName}{item.kind === 'superchat' && <span className="ml-2 text-amber-200">₹{item.amountRupees} · Super Chat</span>}</p><p>{item.content}</p></div>)}<div ref={chatBottom} /></div>
        <div className="border-t border-white/10 p-4">{chatError && <p role="alert" className="mb-3 text-sm text-red-300">{chatError}</p>}
          {!session ? <Link href={'/account?next=' + encodeURIComponent('/?stream=' + streamId)} className="text-sm text-[#ffad97] underline">Sign in to join the chat</Link> : <form onSubmit={send}>
            {superChat && <fieldset disabled={sending} className="mb-3"><legend className="mb-2 text-sm text-amber-200">Super Chat · Balance {balance === null ? 'unavailable' : '₹' + balance}</legend><div className="flex gap-2">{[50, 100, 250].map(value => <Button type="button" key={value} aria-pressed={amount === value} variant={amount === value ? 'default' : 'outline'} onClick={() => setAmount(value)}>₹{value}</Button>)}</div></fieldset>}
            <label htmlFor="chat-message" className="mb-2 block text-sm text-white/60">Chat as {session.user.name}</label>
            <div className="flex gap-2"><Input id="chat-message" aria-label="Chat message" value={message} onChange={event => setMessage(event.target.value)} maxLength={200} disabled={!connected || sending || !playable} /><Button type="submit" aria-label="Send message" disabled={!connected || sending || !playable || !message.trim()}><Send /></Button></div>
            <Button type="button" variant="ghost" aria-pressed={superChat} className="mt-2 text-amber-200" disabled={!connected || sending || !playable || session.user.id === stream.creatorId} onClick={() => setSuperChat(value => !value)}><Sparkles />{superChat ? 'Cancel Super Chat' : 'Super Chat'}</Button>
          </form>}
        </div>
      </aside>
    </div>
  </div>;
}
