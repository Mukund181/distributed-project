import { io, type Socket } from 'socket.io-client';

export const endpoints = {
  identity: process.env.NEXT_PUBLIC_IDENTITY_API_URL ?? 'http://localhost:4001',
  media: process.env.NEXT_PUBLIC_MEDIA_API_URL ?? 'http://localhost:4002',
  realtime: process.env.NEXT_PUBLIC_REALTIME_URL ?? 'http://localhost:4003',
};

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  walletBalanceRupees: number;
};

export type StoredSession = { token: string; user: SessionUser; refreshExpiresAt?: string };
export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

export async function readJson<T>(response: Response): Promise<T> {
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) {
    const issues = payload.issues as { message: string }[] | undefined;
    const message = issues?.[0]?.message ?? (typeof payload?.error === 'string' ? payload.error : `request_failed_${response.status}`);
    throw new ApiError(message, response.status);
  }
  return payload as T;
}

export async function register(input: { name: string; email: string; password: string }): Promise<StoredSession> {
  return establishSession('register', input);
}

export async function login(input: { email: string; password: string }): Promise<StoredSession> {
  return establishSession('login', input);
}

async function establishSession(action: string, input: unknown) {
  return sessionLock(async () => {
    const session = await readJson<StoredSession>(await fetch(`${endpoints.identity}/api/auth/${action}`, { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json', 'x-loop-session': '1' }, body: JSON.stringify(input) }));
    saveSession(session);
    return session;
  });
}

export async function getWallet(): Promise<{ balanceRupees: number; currency: 'INR' }> {
  return readJson<{ balanceRupees: number; currency: 'INR' }>(await authenticatedFetch(`${endpoints.identity}/api/wallet`));
}

export function saveSession(session: StoredSession) {
  localStorage.setItem('loop.session', JSON.stringify(session));
  window.dispatchEvent(new Event('loop-session'));
}

let leavingSession = false;
export function expireSession() {
  if (leavingSession) return;
  leavingSession = true;
  localStorage.removeItem('loop.session');
  window.dispatchEvent(new Event('loop-session'));
  window.location.assign('/account?expired=1');
}

async function sessionLock<T>(work: () => Promise<T>): Promise<T> {
  return navigator.locks ? navigator.locks.request('loop-session-refresh', work) : work();
}
export async function signOut() {
  leavingSession = true;
  localStorage.removeItem('loop.session');
  window.dispatchEvent(new Event('loop-session'));
  try {
    await sessionLock(async () => {
      await fetch(`${endpoints.identity}/api/auth/logout`, { method: 'POST', credentials: 'include', headers: { 'x-loop-session': '1' }, signal: AbortSignal.timeout(10000) });
    });
  } catch { /* Local logout still works if the server is unreachable. */ }
  finally { window.location.assign('/'); }
}

function fresh(token: string) {
  try { return JSON.parse(atob(token.split('.')[1].replaceAll('-', '+').replaceAll('_', '/'))).exp * 1000 > Date.now() + 60000; }
  catch { return false; }
}
let refreshFlight: Promise<StoredSession> | null = null;
export async function getAccessToken(rejectedToken?: string): Promise<string> {
  const current = loadSession();
  if (!current || leavingSession) throw new ApiError('session_expired', 401);
  if (current.refreshExpiresAt && Date.parse(current.refreshExpiresAt) <= Date.now()) {
    expireSession(); throw new ApiError('session_expired', 401);
  }
  if (fresh(current.token) && current.token !== rejectedToken) return current.token;
  if (!refreshFlight) {
    refreshFlight = sessionLock(async () => {
      // Other tabs may have rotated the cookie while we waited for the lock.
      const latest = loadSession();
      if (!latest || leavingSession) throw new ApiError('session_expired', 401);
      if (fresh(latest.token) && latest.token !== rejectedToken) return latest;
      const response = await fetch(`${endpoints.identity}/api/auth/refresh`, { method: 'POST', credentials: 'include', headers: { 'x-loop-session': '1' }, signal: AbortSignal.timeout(10000) });
      if (response.status === 401) { expireSession(); throw new ApiError('session_expired', 401); }
      const renewed = await readJson<StoredSession>(response);
      if (leavingSession || !loadSession()) throw new ApiError('session_expired', 401);
      saveSession(renewed);
      return renewed;
    }).finally(() => { refreshFlight = null; });
  }
  return (await refreshFlight).token;
}

export async function authenticatedFetch(url: string, init: RequestInit = {}) {
  const request = (token: string) => {
    const headers = new Headers(init.headers); headers.set('authorization', 'Bearer ' + token);
    return fetch(url, { ...init, headers });
  };
  const token = await getAccessToken();
  let response = await request(token);
  if (response.status === 401) {
    response = await request(await getAccessToken(token));
    if (response.status === 401) expireSession();
  }
  return response;
}

export function errorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : 'Something went wrong. Please try again.';
  const messages: Record<string, string> = {
    'Failed to fetch': 'Cannot reach the server. Check your connection and try again.',
    invalid_credentials: 'The email or password is incorrect.',
    already_exists: 'An account with this email already exists. Try signing in.',
    invalid_token: 'Your session has expired. Please sign in again.',
    session_expired: 'Your session has expired. Please sign in again.',
    unauthorized: 'Your session has expired. Please sign in again.',
    insufficient_balance: 'Your wallet does not have enough for this Super Chat.',
    self_transfer_not_allowed: 'You cannot send a Super Chat to yourself.',
    cloudinary_not_configured: 'Video uploads are not configured yet.',
    stream_not_found: 'This stream could not be found.',
  };
  return messages[message] ?? message.replaceAll('_', ' ');
}

export type StreamRecord = {
  id: string; roomId: string; creatorId: string; creatorName?: string;
  title: string; description: string; sourceType: 'webcam' | 'screen' | 'upload';
  status: 'live' | 'ended' | 'ready' | 'processing' | 'scheduled';
  playbackUrl: string; viewerCount: number; createdAt: string;
  rtcConfiguration?: RTCConfiguration;
};

export async function listStreams(signal?: AbortSignal) {
  return readJson<{ items: StreamRecord[] }>(await fetch(`${endpoints.media}/api/streams`, { signal }));
}

export async function getStream(id: string, signal?: AbortSignal) {
  return readJson<StreamRecord>(await fetch(`${endpoints.media}/api/streams/${encodeURIComponent(id)}`, { signal }));
}

export function socketRequest<T>(socket: Socket, event: string, data: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    if (!socket.connected) return reject(new Error('Chat is disconnected. Please wait for reconnection.'));
    socket.timeout(10000).emit(event, data, (error: Error | null, result: T & { ok: boolean; error?: string }) => {
      if (error) return reject(new Error('The server did not respond. Please try again.'));
      if (!result?.ok) return reject(new Error(result?.error ?? 'Request failed.'));
      resolve(result);
    });
  });
}

export function loadSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem('loop.session');
    return raw ? JSON.parse(raw) as StoredSession : null;
  } catch {
    return null;
  }
}

export async function createLiveStream<T = unknown>(input: { creatorId: string; title: string; description: string; sourceType: 'webcam' | 'screen' }): Promise<T> {
  return readJson<T>(await authenticatedFetch(`${endpoints.media}/api/streams/live`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input) }));
}

export async function uploadVideo(input: { creatorId: string; title: string; description: string; file: File }): Promise<{ id: string; roomId: string }> {
  const form = new FormData();
  form.set('creatorId', input.creatorId);
  form.set('title', input.title);
  form.set('description', input.description);
  form.set('video', input.file);
  return readJson<{ id: string; roomId: string }>(await authenticatedFetch(`${endpoints.media}/api/media/upload`, { method: 'POST', body: form }));
}

export function connectRealtime(token?: string): Socket {
  const socket = io(endpoints.realtime, {
    auth: callback => {
      if (!token) { callback({}); return; }
      void getAccessToken().then(value => callback({ token: value })).catch(() => callback({ token: 'unavailable' }));
    },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelayMax: 5_000,
  });
  // Refresh authentication in place: do not tear down WebRTC peers on rotation.
  const update = () => {
    if (socket.connected && token && loadSession()) socket.emit('auth:update', { token: loadSession()!.token });
  };
  window.addEventListener('loop-session', update);
  window.addEventListener('storage', update);
  const disconnect = socket.disconnect.bind(socket);
  socket.disconnect = () => {
    window.removeEventListener('loop-session', update);
    window.removeEventListener('storage', update);
    return disconnect();
  };
  socket.on('disconnect', reason => {
    if (reason === 'io server disconnect' && loadSession() && !leavingSession) socket.connect();
  });
  return socket;
}
