import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import jwt from 'jsonwebtoken';
import mongoose, { Schema } from 'mongoose';
import { Server } from 'socket.io';
import { z } from 'zod';
import { BeaconRegistry, CircuitBreaker, LamportClock, VectorClock, type VectorState } from './distributed.js';

const config = {
  port: Number(process.env.PORT ?? 4003),
  mongoUri: process.env.MONGODB_URI ?? 'mongodb://localhost:27017/loop?replicaSet=rs0',
  jwtSecret: process.env.JWT_SECRET ?? 'local-only-change-me',
  requireAuth: process.env.REQUIRE_AUTH === 'true',
  internalKey: process.env.INTERNAL_SERVICE_KEY ?? 'local-internal-key',
  walletRpcUrl: process.env.WALLET_RPC_URL ?? 'http://identity-wallet-service:4001/rpc',
  corsOrigins: (process.env.CORS_ORIGINS ?? 'http://localhost:3000').split(','),
  nodeId: process.env.NODE_ID ?? 'realtime-1',
};

const chatMessageSchema = new Schema(
  {
    roomId: { type: String, required: true, index: true },
    userId: { type: String, required: true, index: true },
    displayName: { type: String, required: true },
    content: { type: String, required: true },
    kind: { type: String, enum: ['message', 'superchat'], default: 'message' },
    amountRupees: { type: Number, default: null },
    lamportTimestamp: { type: Number, required: true, index: true },
    vectorClock: { type: Schema.Types.Mixed, required: true },
    correlationId: { type: String, required: true },
    walletTransactionId: { type: String, default: null },
  },
  { timestamps: true },
);
chatMessageSchema.index({ roomId: 1, lamportTimestamp: 1, _id: 1 });
const ChatMessage = mongoose.model('ChatMessage', chatMessageSchema);

const chatInput = z.object({
  roomId: z.string().min(1).max(128),
  content: z.string().trim().min(1).max(200),
  displayName: z.string().trim().min(1).max(80),
  remoteLamport: z.number().int().min(0).optional(),
  vectorClock: z.record(z.string(), z.number().int().min(0)).default({}),
});
const superChatInput = chatInput.extend({
  streamerId: z.string().min(1),
  amountRupees: z.number().int().min(10).max(500),
  idempotencyKey: z.string().min(8).max(128),
});
const beaconInput = z.object({ nodeId: z.string().min(1), service: z.string().min(1), priority: z.number().int(), timestamp: z.number() });

const roomClocks = new Map<string, { lamport: LamportClock; vector: VectorClock }>();
const beacons = new BeaconRegistry(15_000);
const walletCircuit = new CircuitBreaker(3, 10_000);

function clocksFor(roomId: string) {
  let clocks = roomClocks.get(roomId);
  if (!clocks) {
    clocks = { lamport: new LamportClock(), vector: new VectorClock() };
    roomClocks.set(roomId, clocks);
  }
  return clocks;
}

function socketIdentity(token: unknown) {
  if (typeof token === 'string' && token) {
    try {
      const payload = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload;
      return { userId: String(payload.sub), authenticated: true, expiresAt: (payload.exp ?? 0) * 1000, displayName: typeof payload.name === 'string' ? payload.name : undefined };
    } catch {
      return null;
    }
  }
  return { userId: `guest-${randomUUID()}`, authenticated: false, expiresAt: 0, displayName: undefined };
}

function serializeMessage(message: InstanceType<typeof ChatMessage>) {
  return {
    id: String(message._id),
    roomId: message.roomId,
    userId: message.userId,
    displayName: message.displayName,
    content: message.content,
    kind: message.kind,
    amountRupees: message.amountRupees,
    lamportTimestamp: message.lamportTimestamp,
    vectorClock: message.vectorClock,
    createdAt: message.createdAt,
  };
}

async function debitSuperChat(viewerId: string, input: z.infer<typeof superChatInput>, correlationId: string) {
  return walletCircuit.run(async () => {
    const response = await fetch(config.walletRpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-internal-key': config.internalKey, 'x-correlation-id': correlationId },
      body: JSON.stringify({ jsonrpc: '2.0', id: correlationId, method: 'wallet.transferSuperChat', params: { viewerId, streamerId: input.streamerId, amountRupees: input.amountRupees, message: input.content, idempotencyKey: input.idempotencyKey, correlationId } }),
      signal: AbortSignal.timeout(3_000),
    });
    const payload = await response.json() as { result?: { transactionId: string; balanceRupees: number }; error?: { message: string } };
    if (!response.ok || !payload.result) throw new Error(payload.error?.message ?? 'wallet_rpc_failed');
    return payload.result;
  });
}

const app = express();
app.set('trust proxy', 1);
app.use(helmet());
app.use(cors({ origin: config.corsOrigins, credentials: true }));
app.use(express.json({ limit: '256kb' }));
app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'realtime', mongo: mongoose.connection.readyState === 1, coordinator: beacons.snapshot().coordinator }));

app.get('/api/chat/rooms/:roomId/messages', async (req, res) => {
  const limit = Math.min(Number(req.query.limit ?? 50), 100);
  const messages = await ChatMessage.find({ roomId: req.params.roomId }).sort({ lamportTimestamp: -1, _id: -1 }).limit(limit);
  res.json({ items: messages.reverse().map(serializeMessage) });
});

app.get('/api/chat/rooms/:roomId/snapshot', async (req, res) => {
  const clocks = clocksFor(req.params.roomId);
  const messageCount = await ChatMessage.countDocuments({ roomId: req.params.roomId });
  const sockets = await io.in(req.params.roomId).fetchSockets();
  res.json({ roomId: req.params.roomId, messageCount, connectedClients: sockets.length, lamportTimestamp: clocks.lamport.read(), vectorClock: clocks.vector.read(), cluster: beacons.snapshot(), capturedAt: new Date().toISOString() });
});

app.post('/internal/beacon', (req, res) => {
  if (req.header('x-internal-key') !== config.internalKey) return res.status(401).json({ error: 'unauthorized' });
  const beacon = beaconInput.parse(req.body);
  beacons.observe(beacon);
  res.json({ accepted: true, coordinator: beacons.snapshot().coordinator });
});

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (error instanceof z.ZodError) return res.status(400).json({ error: 'validation_error', issues: error.issues });
  const typed = error as Error;
  console.error(JSON.stringify({ level: 'error', service: 'realtime', message: typed.message }));
  res.status(500).json({ error: typed.message || 'internal_error' });
});

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: { origin: config.corsOrigins, credentials: true },
  transports: ['websocket', 'polling'],
  pingInterval: 10_000,
  pingTimeout: 8_000,
});

io.use((socket, next) => {
  const identity = socketIdentity(socket.handshake.auth?.token);
  if (!identity) return next(new Error('unauthorized'));
  socket.data.userId = identity.userId;
  socket.data.authenticated = identity.authenticated;
  socket.data.verifiedName = identity.displayName;
  socket.data.expiresAt = identity.expiresAt;
  next();
});

io.on('connection', (socket) => {
  let expiryTimer: ReturnType<typeof setTimeout> | undefined;
  const scheduleExpiry = () => {
    clearTimeout(expiryTimer);
    if (socket.data.authenticated) expiryTimer = setTimeout(() => socket.disconnect(true), Math.max(0, socket.data.expiresAt - Date.now()));
  };
  scheduleExpiry();
  socket.on('disconnect', () => clearTimeout(expiryTimer));
  socket.on('auth:update', (data) => {
    const identity = socketIdentity(data?.token);
    if (!identity?.authenticated || identity.userId !== socket.data.userId) { socket.disconnect(true); return; }
    socket.data.expiresAt = identity.expiresAt;
    scheduleExpiry();
  });
  socket.on('room:join', async (raw, acknowledge = () => {}) => {
    try {
      const { roomId, displayName, role } = z.object({ roomId: z.string().min(1), displayName: z.string().min(1).max(80), role: z.enum(['broadcaster', 'viewer']).default('viewer') }).parse(raw);
      const stream = await mongoose.connection.collection('streams').findOne({ roomId });
      if (!stream || !['live', 'ready'].includes(stream.status)) throw new Error('This stream is not available for chat.');
      if (role === 'broadcaster' && (!socket.data.authenticated || stream.creatorId !== socket.data.userId || stream.status !== 'live')) throw new Error('Only the creator can broadcast this stream.');
      socket.data.broadcaster = role === 'broadcaster';
      await socket.join(roomId);
      socket.data.displayName = socket.data.verifiedName ?? displayName;
      const history = await ChatMessage.find({ roomId }).sort({ lamportTimestamp: -1, _id: -1 }).limit(50);
      const peers = (await io.in(roomId).fetchSockets()).map((peer) => ({ socketId: peer.id, displayName: peer.data.displayName, broadcaster: peer.data.broadcaster })).filter((peer) => peer.socketId !== socket.id);
      const roomClock = clocksFor(roomId);
      acknowledge({ ok: true, history: history.reverse().map(serializeMessage), peers, clocks: { lamportTimestamp: roomClock.lamport.read(), vectorClock: roomClock.vector.read() } });
      socket.to(roomId).emit('presence:joined', { socketId: socket.id, displayName: socket.data.displayName, broadcaster: socket.data.broadcaster });
    } catch (error) {
      acknowledge({ ok: false, error: error instanceof Error ? error.message : 'invalid_request' });
    }
  });

  socket.on('chat:message', async (raw, acknowledge = () => {}) => {
    try {
      const input = chatInput.parse(raw);
      if (!socket.data.authenticated) throw new Error('Sign in to send a message.');
      if (!socket.rooms.has(input.roomId)) throw new Error('Join the stream before sending a message.');
      input.displayName = socket.data.displayName;
      const clocks = clocksFor(input.roomId);
      const lamportTimestamp = clocks.lamport.tick(input.remoteLamport);
      clocks.vector.merge(input.vectorClock as VectorState);
      const vectorClock = clocks.vector.tick(config.nodeId);
      const saved = await ChatMessage.create({ roomId: input.roomId, userId: socket.data.userId, displayName: input.displayName, content: input.content, kind: 'message', lamportTimestamp, vectorClock, correlationId: randomUUID() });
      const event = serializeMessage(saved);
      io.to(input.roomId).emit('chat:message', event);
      acknowledge({ ok: true, event });
    } catch (error) {
      acknowledge({ ok: false, error: error instanceof Error ? error.message : 'message_failed' });
    }
  });

  socket.on('chat:superchat', async (raw, acknowledge = () => {}) => {
    const correlationId = randomUUID();
    try {
      if (!socket.data.authenticated) throw new Error('sign_in_required');
      const input = superChatInput.parse(raw);
      if (!socket.rooms.has(input.roomId)) throw new Error('Join the stream before sending a Super Chat.');
      const stream = await mongoose.connection.collection('streams').findOne({ roomId: input.roomId });
      if (!stream || !['live', 'ready'].includes(stream.status) || stream.creatorId !== input.streamerId) throw new Error('The Super Chat recipient does not match this stream.');
      input.displayName = socket.data.displayName;
      const wallet = await debitSuperChat(socket.data.userId, input, correlationId);
      const previous = await ChatMessage.findOne({ walletTransactionId: wallet.transactionId });
      if (previous) {
        acknowledge({ ok: true, event: serializeMessage(previous), wallet });
        return;
      }
      const clocks = clocksFor(input.roomId);
      const lamportTimestamp = clocks.lamport.tick(input.remoteLamport);
      clocks.vector.merge(input.vectorClock as VectorState);
      const vectorClock = clocks.vector.tick(config.nodeId);
      const saved = await ChatMessage.create({ roomId: input.roomId, userId: socket.data.userId, displayName: input.displayName, content: input.content, kind: 'superchat', amountRupees: input.amountRupees, lamportTimestamp, vectorClock, correlationId, walletTransactionId: wallet.transactionId });
      const event = serializeMessage(saved);
      io.to(input.roomId).emit('chat:message', event);
      acknowledge({ ok: true, event, wallet });
    } catch (error) {
      acknowledge({ ok: false, correlationId, error: error instanceof Error ? error.message : 'superchat_failed' });
    }
  });

  for (const eventName of ['webrtc:offer', 'webrtc:answer', 'webrtc:ice'] as const) {
    socket.on(eventName, (raw, acknowledge = () => {}) => {
      try {
        const payload = z.object({ targetSocketId: z.string().min(1), roomId: z.string().min(1), data: z.unknown() }).parse(raw);
        const target = io.sockets.sockets.get(payload.targetSocketId);
        if (!socket.rooms.has(payload.roomId) || !target?.rooms.has(payload.roomId)) throw new Error('Both peers must be in the same stream.');
        if (eventName === 'webrtc:offer' && !socket.data.broadcaster) throw new Error('Only the creator can send video offers.');
        io.to(payload.targetSocketId).emit(eventName, { fromSocketId: socket.id, roomId: payload.roomId, data: payload.data });
        acknowledge({ ok: true });
      } catch (error) {
        acknowledge({ ok: false, error: error instanceof Error ? error.message : 'signaling_failed' });
      }
    });
  }

  socket.on('disconnecting', () => {
    for (const roomId of socket.rooms) {
      if (roomId !== socket.id) socket.to(roomId).emit('presence:left', { socketId: socket.id });
    }
  });
});

await mongoose.connect(config.mongoUri);
beacons.observe({ nodeId: config.nodeId, service: 'realtime', priority: 3, timestamp: Date.now() });
const server = httpServer.listen(config.port, () => console.log(JSON.stringify({ level: 'info', service: 'realtime', nodeId: config.nodeId, port: config.port })));
const beaconTimer = setInterval(() => {
  beacons.observe({ nodeId: config.nodeId, service: 'realtime', priority: 3, timestamp: Date.now() });
  io.emit('cluster:state', beacons.snapshot());
}, 5_000);

async function shutdown() {
  clearInterval(beaconTimer);
  io.close();
  server.close();
  await mongoose.disconnect();
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
