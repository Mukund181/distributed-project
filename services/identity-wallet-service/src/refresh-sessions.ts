import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import mongoose, { Schema } from 'mongoose';

const lifetime = 7 * 24 * 60 * 60 * 1000;
const cookieName = 'loop_refresh';
const Session = mongoose.model('RefreshSession', new Schema({
  _id: { type: String, required: true },
  userId: { type: Schema.Types.ObjectId, required: true },
  tokenHash: { type: String, required: true },
  usedHashes: { type: [String], default: [] },
  generation: { type: Number, default: 0 },
  previousHash: { type: String, default: '' },
  rotatedAt: { type: Date, default: null },
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
}));
const hash = (token: string) => createHash('sha256').update(token).digest('hex');
function cookieOptions(req: Request) {
  return { httpOnly: true, sameSite: 'lax' as const, path: '/api/auth', secure: req.secure || Boolean(req.header('origin')?.startsWith('https://')) };
}
function cookieToken(req: Request) {
  const value = req.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
  return value && /^[a-f0-9-]{36}\.[a-f0-9]{64}$/.test(value) ? value : null;
}
function setCookie(req: Request, res: Response, token: string, expiresAt: Date) {
  res.cookie(cookieName, token, { ...cookieOptions(req), expires: expiresAt });
}
export function guardSessionRequest(origins: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store');
    // A custom header forces cross-origin browser requests through CORS preflight.
    if (req.header('x-loop-session') !== '1' || (req.header('origin') && !origins.includes(req.header('origin')!))) {
      res.status(403).json({ error: 'untrusted_session_request' }); return;
    }
    next();
  };
}
export async function revokeRefresh(req: Request, res: Response) {
  const token = cookieToken(req);
  if (token) await Session.deleteOne({ _id: token.split('.')[0], $or: [{ tokenHash: hash(token) }, { usedHashes: hash(token) }] });
  res.clearCookie(cookieName, cookieOptions(req));
}
export async function issueRefresh(req: Request, res: Response, userId: mongoose.Types.ObjectId) {
  await revokeRefresh(req, res);
  const id = randomUUID();
  const token = `${id}.${randomBytes(32).toString('hex')}`;
  const expiresAt = new Date(Date.now() + lifetime);
  await Session.create({ _id: id, userId, tokenHash: hash(token), expiresAt });
  setCookie(req, res, token, expiresAt);
  return expiresAt.toISOString();
}
export async function rotateRefresh(req: Request, res: Response, signingKey: string) {
  const token = cookieToken(req);
  if (!token) { res.clearCookie(cookieName, cookieOptions(req)); return null; }
  const id = token.split('.')[0];
  const current = await Session.findById(id);
  const deriveToken = (generation: number) => `${id}.${createHmac('sha256', signingKey).update(`loop-refresh:${id}:${generation}`).digest('hex')}`;
  const nextToken = deriveToken((current?.generation ?? 0) + 1);
  const session = await Session.findOneAndUpdate(
    { _id: id, tokenHash: hash(token), expiresAt: { $gt: new Date() } },
    { $set: { tokenHash: hash(nextToken), previousHash: hash(token), rotatedAt: new Date() }, $inc: { generation: 1 }, $push: { usedHashes: hash(token) } },
    { new: true },
  );
  if (!session) {
    // A tab may navigate after the server rotates but before it receives the
    // cookie. For five seconds, return the SAME replacement for that one token.
    // This does not extend expiry or advance the rotation again. The raw token
    // is reconstructed with the server key, never stored in MongoDB.
    const concurrent = await Session.findOne({ _id: id, previousHash: hash(token), rotatedAt: { $gt: new Date(Date.now() - 5000) }, expiresAt: { $gt: new Date() } });
    if (concurrent) {
      const replacement = deriveToken(concurrent.generation);
      if (hash(replacement) === concurrent.tokenHash) {
        setCookie(req, res, replacement, concurrent.expiresAt);
        return concurrent;
      }
    }
    // Reuse of a consumed token revokes the entire refresh session.
    await Session.deleteOne({ _id: id, usedHashes: hash(token) });
    res.clearCookie(cookieName, cookieOptions(req));
    return null;
  }
  setCookie(req, res, nextToken, session.expiresAt);
  return session;
}
