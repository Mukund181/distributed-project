import { createHmac, randomUUID } from 'node:crypto';

type TurnConfig = { urls: string[]; secret: string };
export function readTurnConfig(env: Record<string, string | undefined>): TurnConfig | undefined {
  const urls = (env.TURN_URLS ?? '').split(',').map(value => value.trim()).filter(Boolean);
  const secret = env.TURN_SECRET ?? '';
  if (!urls.length && !secret) return undefined;
  if (!urls.length || secret.length < 32 || urls.some(url => !/^turns?:[^\s]+$/.test(url))) {
    throw new Error('TURN_URLS must contain turn: or turns: URLs and TURN_SECRET must have at least 32 characters.');
  }
  return { urls, secret };
}

export function rtcConfiguration(turn: TurnConfig | undefined, now = Date.now()) {
  const iceServers: { urls: string[]; username?: string; credential?: string }[] = [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  ];
  if (turn) {
    // Coturn REST credentials expire after one hour. The shared secret stays on the servers.
    const username = `${Math.floor(now / 1000) + 3600}:${randomUUID()}`;
    iceServers.push({ urls: turn.urls, username, credential: createHmac('sha1', turn.secret).update(username).digest('base64') });
  }
  return { iceServers };
}
