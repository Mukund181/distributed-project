'use client';
import { useEffect, useRef, useState, type ChangeEvent, type SyntheticEvent } from 'react';
import Link from '@/components/app-link';
import { CircleStop, MonitorUp, Radio, Send, Upload, Video } from 'lucide-react';
import type { Socket } from 'socket.io-client';
import { AppHeader } from '@/components/app-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { authenticatedFetch, connectRealtime, createLiveStream, endpoints, errorMessage, getStream, loadSession, readJson, socketRequest, uploadVideo } from '@/lib/loop-client';
import { useSession } from '@/lib/use-session';
import { createIceQueue } from '@/lib/rtc';

type Mode = 'webcam' | 'screen' | 'upload';
type Status = 'idle' | 'preparing' | 'ready' | 'starting' | 'live' | 'uploading' | 'published';
type Peer = { peer: RTCPeerConnection; ice: ReturnType<typeof createIceQueue> };
type LiveResult = { stream: { id: string; roomId: string }; rtcConfiguration: RTCConfiguration };
type ChatMessage = { id: string; displayName: string; content: string; kind: string; amountRupees?: number; lamportTimestamp: number };
export default function StudioPage() {
  const { session, ready } = useSession();
  const [mode, setMode] = useState<Mode>('webcam');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState('');
  const [shareUrl, setShareUrl] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const [chatConnected, setChatConnected] = useState(false);
  const [chatRoom, setChatRoom] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [message, setMessage] = useState('');
  const [chatError, setChatError] = useState('');
  const [sending, setSending] = useState(false);
  const chatLog = useRef<HTMLDivElement>(null);
  const chatClock = useRef(0);
  const sendingRef = useRef(false);
  const video = useRef<HTMLVideoElement>(null);
  const source = useRef<MediaStream | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const peers = useRef(new Map<string, Peer>());
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const broadcast = useRef<{ id: string; token: string } | null>(null);
  const fileUrl = useRef<string | null>(null);
  const busyRef = useRef(false);
  const mounted = useRef(true);
  const busy = ['preparing', 'starting', 'uploading'].includes(status);

  function receiveMessages(incoming: ChatMessage[]) {
    for (const item of incoming) chatClock.current = Math.max(chatClock.current, item.lamportTimestamp);
    setMessages(previous => [...new Map([...previous, ...incoming].map(item => [item.id, item])).values()]
      .sort((a, b) => a.lamportTimestamp - b.lamportTimestamp || a.id.localeCompare(b.id)).slice(-100));
  }
  useEffect(() => {
    if (chatLog.current) chatLog.current.scrollTop = chatLog.current.scrollHeight;
  }, [messages]);

  async function sendMessage(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    const socket = socketRef.current;
    const content = message.trim();
    if (!session || !socket || !chatRoom || !chatConnected || status !== 'live' || !content || sendingRef.current) return;
    sendingRef.current = true; setSending(true); setChatError('');
    try {
      const result = await socketRequest<{ event: ChatMessage }>(socket, 'chat:message', {
        roomId: chatRoom, displayName: session.user.name, content, remoteLamport: chatClock.current, vectorClock: {},
      });
      if (socketRef.current !== socket) return;
      receiveMessages([result.event]); setMessage('');
    } catch (caught) {
      if (socketRef.current === socket) setChatError(errorMessage(caught));
    } finally { sendingRef.current = false; setSending(false); }
  }

  function releaseSource() {
    source.current?.getTracks().forEach(track => track.stop());
    source.current = null;
    if (fileUrl.current) { URL.revokeObjectURL(fileUrl.current); fileUrl.current = null; }
    if (video.current) { video.current.srcObject = null; video.current.removeAttribute('src'); video.current.load(); }
  }
  function disconnect() {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    socketRef.current?.disconnect(); socketRef.current = null;
    setChatConnected(false);
    peers.current.forEach(({ peer }) => peer.close()); peers.current.clear();
  }
  async function endRecord(keepalive = false) {
    const current = broadcast.current;
    if (!current) return;
    await readJson(await authenticatedFetch(endpoints.media + '/api/streams/' + current.id + '/end', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}', keepalive }));
    broadcast.current = null;
  }
  useEffect(() => {
    mounted.current = true;
    const selected = new URLSearchParams(window.location.search).get('source');
    if (selected === 'screen' || selected === 'upload') setMode(selected);
    const leave = () => { void endRecord(true).catch(() => undefined); };
    window.addEventListener('pagehide', leave);
    return () => { mounted.current = false; window.removeEventListener('pagehide', leave); leave(); disconnect(); releaseSource(); };
  }, []);

  function changeMode(value: Mode) {
    releaseSource(); setMode(value); setStatus('idle'); setError(''); setFile(null); setShareUrl(''); setCopyStatus('');
    setChatRoom(null); setMessages([]); setMessage(''); setChatError(''); chatClock.current = 0;
  }
  async function prepare() {
    if (busyRef.current) return;
    busyRef.current = true; setError(''); setStatus('preparing');
    releaseSource();
    try {
      if (!navigator.mediaDevices) throw new Error('Camera and screen sharing need localhost or an HTTPS connection.');
      const media = mode === 'screen'
        ? await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true })
        : await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: true });
      if (!mounted.current) { media.getTracks().forEach(track => track.stop()); return; }
      source.current = media;
      if (video.current) { video.current.srcObject = media; video.current.muted = true; await video.current.play(); }
      media.getVideoTracks()[0]?.addEventListener('ended', () => { void stop(); }, { once: true });
      setStatus('ready');
    } catch (caught) {
      setStatus('idle'); setError(errorMessage(caught));
    } finally { busyRef.current = false; }
  }
  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0];
    releaseSource(); setFile(null); setStatus('idle'); setError('');
    if (!selected) return;
    if (selected.size > 100 * 1024 * 1024) { setError('Choose a video smaller than 100 MB.'); return; }
    if (!/\.(mp4|webm|mov)$/i.test(selected.name)) { setError('Choose an MP4, WebM or MOV video.'); return; }
    setFile(selected); fileUrl.current = URL.createObjectURL(selected);
    if (video.current) video.current.src = fileUrl.current;
    setStatus('ready');
  }
  function getPeer(id: string, roomId: string, config: RTCConfiguration, socket: Socket) {
    const existing = peers.current.get(id);
    if (existing) return existing;
    const peer = new RTCPeerConnection(config);
    const ice = createIceQueue(peer);
    source.current?.getTracks().forEach(track => peer.addTrack(track, source.current!));
    peer.onicecandidate = event => { if (event.candidate) socket.emit('webrtc:ice', { targetSocketId: id, roomId, data: event.candidate.toJSON() }); };
    peers.current.set(id, { peer, ice });
    return { peer, ice };
  }
  async function publish() {
    const current = loadSession();
    if (!current || busyRef.current || status !== 'ready') return;
    if (title.trim().length < 3) { setError('Give your stream a title of at least 3 characters.'); return; }
    busyRef.current = true; setError('');
    try {
      if (mode === 'upload') {
        if (!file) throw new Error('Choose a video first.');
        setStatus('uploading');
        const uploaded = await uploadVideo({ creatorId: current.user.id, title: title.trim(), description, file });
        setShareUrl(window.location.origin + '/?stream=' + uploaded.id); setStatus('published'); return;
      }
      if (!source.current?.getVideoTracks().some(track => track.readyState === 'live')) throw new Error('Enable your camera or choose a screen first.');
      setStatus('starting');
      setMessages([]); setMessage(''); setChatError(''); chatClock.current = 0;
      const result = await createLiveStream<LiveResult>({ creatorId: current.user.id, title: title.trim(), description, sourceType: mode });
      setChatRoom(result.stream.roomId);
      broadcast.current = { id: result.stream.id, token: current.token };
      const socket = connectRealtime(current.token); socketRef.current = socket;
      const fail = (caught: unknown) => { if (mounted.current) setError(errorMessage(caught)); };
      const pendingOffers = new Set<string>();
      const offerTo = async (id: string) => {
        if (pendingOffers.has(id)) return;
        pendingOffers.add(id);
        try {
          // Fetch fresh relay credentials for late viewers, even during long broadcasts.
          const latest = await getStream(result.stream.id);
          if (socketRef.current !== socket || !socket.connected) return;
          const { peer } = getPeer(id, result.stream.roomId, latest.rtcConfiguration ?? result.rtcConfiguration, socket);
          if (peer.signalingState !== 'stable') return;
          await peer.setLocalDescription(await peer.createOffer());
          socket.emit('webrtc:offer', { targetSocketId: id, roomId: result.stream.roomId, data: peer.localDescription });
        } finally { pendingOffers.delete(id); }
      };
      const join = async () => {
        peers.current.forEach(({ peer }) => peer.close()); peers.current.clear();
        const ack = await socketRequest<{ history: ChatMessage[]; peers: { socketId: string; broadcaster?: boolean }[] }>(socket, 'room:join', { roomId: result.stream.roomId, displayName: current.user.name, role: 'broadcaster' });
        if (socketRef.current !== socket) return;
        receiveMessages(ack.history); setChatConnected(true); setChatError('');
        await Promise.all(ack.peers.filter(peer => !peer.broadcaster).map(peer => offerTo(peer.socketId)));
      };
      socket.on('chat:message', (item: ChatMessage) => {
        if (socketRef.current !== socket) return;
        receiveMessages([item]);
        if (item.kind === 'superchat') window.dispatchEvent(new Event('loop-session'));
      });
      socket.on('presence:joined', ({ socketId, broadcaster }: { socketId: string; broadcaster?: boolean }) => { if (!broadcaster) void offerTo(socketId).catch(fail); });
      socket.on('presence:left', ({ socketId }: { socketId: string }) => { peers.current.get(socketId)?.peer.close(); peers.current.delete(socketId); });
      socket.on('webrtc:answer', ({ fromSocketId, data }: { fromSocketId: string; data: RTCSessionDescriptionInit }) => {
        void (async () => { const target = peers.current.get(fromSocketId); if (target) { await target.peer.setRemoteDescription(data); await target.ice.flush(); } })().catch(fail);
      });
      socket.on('webrtc:ice', ({ fromSocketId, data }: { fromSocketId: string; data: RTCIceCandidateInit }) => { void getPeer(fromSocketId, result.stream.roomId, result.rtcConfiguration, socket).ice.add(data).catch(fail); });
      socket.on('disconnect', () => { setChatConnected(false); setError('Connection lost. Reconnecting to your viewers…'); });
      socket.on('connect_error', () => setChatConnected(false));
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Cannot connect to the live room. Please try again.')), 12000);
        const firstJoin = () => { void join().then(() => { clearTimeout(timeout); resolve(); }).catch(caught => { clearTimeout(timeout); reject(caught); }); };
        if (socket.connected) firstJoin(); else socket.once('connect', firstJoin);
      });
      socket.on('connect', () => { void join().then(() => setError('')).catch(fail); });
      const beacon = async () => {
        try {
          await readJson(await authenticatedFetch(endpoints.media + '/api/streams/' + result.stream.id + '/beacon', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ viewerCount: peers.current.size }) }));
        } catch (caught) { fail(caught); }
      };
      void beacon(); timer.current = setInterval(() => void beacon(), 10000);
      setShareUrl(window.location.origin + '/?stream=' + result.stream.id); setStatus('live');
    } catch (caught) {
      disconnect(); await endRecord().catch(() => undefined);
      setError(errorMessage(caught)); setStatus('ready');
    } finally { busyRef.current = false; }
  }
  async function stop() {
    disconnect(); releaseSource(); setChatConnected(false);
    try { await endRecord(); setStatus('idle'); }
    catch (caught) { setError(errorMessage(caught)); setStatus('idle'); }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(shareUrl); setCopyStatus('Link copied'); }
    catch { setCopyStatus('Select and copy the link below.'); }
  }
  return <main className="min-h-screen bg-[#090b0f] text-white"><AppHeader />
    {!ready ? <p className="p-10 text-center">Loading your account…</p> : !session ? <section className="mx-auto max-w-xl p-8 text-center"><h1 className="mt-12 text-3xl font-bold">Make yourself at home.</h1><p className="mt-4 text-white/60">Sign in to start a stream or publish your first video.</p><Link href={'/account?next=' + encodeURIComponent('/studio?source=' + mode)} className="mt-7 inline-block rounded-full bg-[#ff5d3a] px-6 py-3 font-semibold">Sign in or create an account</Link></section> : <div className="mx-auto max-w-7xl p-4 sm:p-6">
      <h1 className="mb-6 text-3xl font-bold">Creator Studio</h1>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section className="min-w-0">
          <div className="relative aspect-video overflow-hidden rounded-2xl border border-white/10 bg-black">
            <video ref={video} muted playsInline controls={mode === 'upload'} aria-label="Creator preview" className="h-full w-full object-contain" />
            {status === 'idle' && <div className="pointer-events-none absolute inset-0 grid place-items-center p-6 text-center"><div><Video className="mx-auto mb-4 size-9 text-white/40" /><h2 className="text-xl font-semibold">Your preview appears here</h2><p className="mt-2 text-sm text-white/50">Choose a source below. You’re in control of when you go live.</p></div></div>}
            {status === 'preparing' && <output className="absolute inset-0 grid place-items-center bg-black/70">Waiting for your permission…</output>}
            {status === 'live' && <span className="absolute left-4 top-4 rounded-full bg-red-500 px-3 py-1 text-sm font-bold">LIVE</span>}
          </div>
          <Tabs className="mt-5" value={mode} onValueChange={value => changeMode(value as Mode)}><TabsList className="h-12 w-full"><TabsTrigger value="webcam" disabled={busy || status === 'live'}><Video />Webcam</TabsTrigger><TabsTrigger value="screen" disabled={busy || status === 'live'}><MonitorUp />Screen</TabsTrigger><TabsTrigger value="upload" disabled={busy || status === 'live'}><Upload />Upload</TabsTrigger></TabsList></Tabs>
          {mode === 'upload' ? <div className="mt-4"><label htmlFor="video-upload" className="mb-2 block text-sm text-white/65">Video file · MP4, WebM or MOV · Up to 100 MB</label><Input id="video-upload" type="file" accept="video/mp4,video/webm,video/quicktime" disabled={busy} onChange={chooseFile} className="h-auto p-3" /></div> : <Button className="mt-4 h-11" variant="outline" onClick={() => void prepare()} disabled={busy || status === 'live'}>{mode === 'screen' ? 'Choose screen' : 'Enable camera & microphone'}</Button>}
        </section>
        <div className="min-w-0 space-y-6">
        {chatRoom && <aside aria-label="Creator live chat" className="flex h-[520px] min-w-0 flex-col rounded-2xl border border-white/10 bg-white/[0.025]">
          <div className="border-b border-white/10 p-4"><h2 className="font-semibold">Live chat</h2><output className="mt-1 block text-sm text-white/50">{status !== 'live' && status !== 'starting' ? 'Chat closed' : chatConnected ? 'Connected' : 'Connecting…'}</output></div>
          <div ref={chatLog} role="log" aria-label="Stream chat" aria-live="polite" className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
            {!messages.length && <p className="text-sm text-white/45">Messages from your viewers will appear here.</p>}
            {messages.map(item => <div key={item.id} className={'break-words rounded-xl p-3 text-sm ' + (item.kind === 'superchat' ? 'border border-amber-300/25 bg-amber-300/10' : 'bg-white/5')}>
              <p className="mb-1 font-semibold text-white/60">{item.displayName}{item.kind === 'superchat' && <span className="ml-2 text-amber-200">₹{item.amountRupees} · Super Chat</span>}</p><p>{item.content}</p>
            </div>)}
          </div>
          <form onSubmit={sendMessage} className="border-t border-white/10 p-4">
            {chatError && <p role="alert" className="mb-3 text-sm text-red-300">{chatError}</p>}
            <label htmlFor="creator-chat-message" className="mb-2 block text-sm text-white/60">Chat as {session.user.name}</label>
            <div className="flex gap-2"><Input id="creator-chat-message" aria-label="Chat message" placeholder="Say something to your viewers" value={message} onChange={event => setMessage(event.target.value)} maxLength={200} disabled={!chatConnected || sending || status !== 'live'} /><Button type="submit" aria-label="Send message" disabled={!chatConnected || sending || status !== 'live' || !message.trim()}><Send /></Button></div>
          </form>
        </aside>}
        <section className="h-fit rounded-2xl border border-white/10 bg-white/[0.025] p-6">
          <output className="mb-5 text-sm text-white/60">{status === 'live' ? (chatConnected ? 'Your stream is live' : 'Reconnecting…') : status === 'ready' ? 'Preview ready. Add a title to publish.' : status === 'published' ? 'Video published' : status === 'uploading' ? 'Uploading your video…' : status === 'starting' ? 'Connecting your live room…' : 'Set up your stream'}</output>
          <label htmlFor="stream-title" className="text-sm text-white/65">Title</label><Input id="stream-title" value={title} onChange={event => setTitle(event.target.value)} maxLength={120} placeholder="What are you sharing today?" disabled={busy || status === 'live'} className="mb-5 mt-2 h-11" />
          <label htmlFor="stream-description" className="text-sm text-white/65">Description</label><textarea id="stream-description" value={description} onChange={event => setDescription(event.target.value)} maxLength={1000} disabled={busy || status === 'live'} placeholder="Tell people a little about it." className="mt-2 min-h-28 w-full rounded-xl border border-white/15 bg-white/5 p-3 text-sm" />
          {error && <p role="alert" className="mt-4 rounded-xl bg-red-400/10 p-3 text-sm text-red-300">{error}</p>}
          {status === 'live' ? <Button className="mt-5 h-11 w-full bg-red-500" onClick={() => void stop()}><CircleStop />End stream</Button> : <Button className="mt-5 h-11 w-full" onClick={() => void publish()} disabled={status !== 'ready' || title.trim().length < 3}>{mode === 'upload' ? <Upload /> : <Radio />}{status === 'uploading' ? 'Uploading…' : status === 'starting' ? 'Connecting…' : mode === 'upload' ? 'Upload & publish' : 'Go live'}</Button>}
          {shareUrl && <div className="mt-5 rounded-xl border border-emerald-300/20 bg-emerald-300/5 p-4"><p className="mb-3 text-sm text-emerald-300">{status === 'live' ? 'Invite someone to watch' : 'Your stream link'}</p><a href={shareUrl} target="_blank" rel="noreferrer" className="break-all text-sm underline">{shareUrl}</a><Button onClick={() => void copy()} variant="outline" className="mt-3">Copy link</Button>{copyStatus && <output className="mt-2 text-sm">{copyStatus}</output>}</div>}
          {status === 'published' && <Button variant="outline" className="mt-4" onClick={() => changeMode(mode)}>Create another</Button>}
        </section>
        </div>
      </div>
    </div>}
  </main>;
}
