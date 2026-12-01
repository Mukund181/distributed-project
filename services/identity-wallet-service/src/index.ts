import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import jwt from 'jsonwebtoken';
import mongoose, { Schema } from 'mongoose';
import { z } from 'zod';
import { rupeesToPaisa } from './money.js';
import { guardSessionRequest, issueRefresh, revokeRefresh, rotateRefresh } from './refresh-sessions.js';

const config = {
  port: Number(process.env.PORT ?? 4001),
  mongoUri: process.env.MONGODB_URI ?? 'mongodb://localhost:27017/loop?replicaSet=rs0',
  jwtSecret: process.env.JWT_SECRET ?? 'local-only-change-me',
  internalKey: process.env.INTERNAL_SERVICE_KEY ?? 'local-internal-key',
  corsOrigins: (process.env.CORS_ORIGINS ?? 'http://localhost:3000').split(','),
  realtimeUrl: process.env.REALTIME_INTERNAL_URL ?? 'http://realtime-service:4003',
};

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, index: true },
    passwordHash: { type: String },
    password: { type: String },
    hashedPassword: { type: String },
    walletBalancePaisa: { type: Number, required: true, default: 50_000, min: 0 },
  },
  { timestamps: true, strict: false },
);

const transactionSchema = new Schema(
  {
    idempotencyKey: { type: String, required: true, unique: true, index: true },
    senderId: { type: Schema.Types.ObjectId, required: true, index: true },
    receiverId: { type: Schema.Types.ObjectId, required: true, index: true },
    amountPaisa: { type: Number, required: true },
    message: { type: String, required: true },
    status: { type: String, enum: ['committed'], default: 'committed' },
    correlationId: { type: String, required: true },
  },
  { timestamps: true },
);

const leaseSchema = new Schema(
  {
    _id: { type: String, required: true },
    owner: { type: String, required: true },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  { versionKey: false },
);

const outboxSchema = new Schema(
  {
    type: { type: String, required: true },
    aggregateId: { type: String, required: true, index: true },
    payload: { type: Schema.Types.Mixed, required: true },
    publishedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

const User = mongoose.model('User', userSchema);
const WalletTransaction = mongoose.model('WalletTransaction', transactionSchema);
const Lease = mongoose.model('Lease', leaseSchema);
const OutboxEvent = mongoose.model('OutboxEvent', outboxSchema);

const registerInput = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.email(),
  password: z.string().min(8).max(72),
});
const loginInput = z.object({ email: z.email(), password: z.string().min(1) });
const superChatInput = z.object({
  streamerId: z.string().min(1),
  amountRupees: z.number().int().min(10).max(500),
  message: z.string().trim().min(1).max(200),
  idempotencyKey: z.string().min(8).max(128),
});

type AuthenticatedRequest = Request & { userId?: string };

function publicUser(user: InstanceType<typeof User>) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    walletBalanceRupees: user.walletBalancePaisa / 100,
  };
}

function signToken(userId: string, name: string) {
  return jwt.sign({ sub: userId, name, service: 'identity-wallet', jti: randomUUID() }, config.jwtSecret, { expiresIn: '15m' });
}

function authenticate(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const token = req.header('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'missing_token' });
  try {
    const payload = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload;
    req.userId = String(payload.sub);
    next();
  } catch {
    res.status(401).json({ error: 'invalid_token' });
  }
}

async function acquireLease(key: string, owner: string, ttlMs = 5_000) {
  const deadline = Date.now() + 2_000;
  while (Date.now() < deadline) {
    const now = new Date();
    try {
      const lease = await Lease.findOneAndUpdate(
        { _id: key, $or: [{ expiresAt: { $lte: now } }, { owner }] },
        { $set: { owner, expiresAt: new Date(Date.now() + ttlMs) } },
        { upsert: true, new: true },
      );
      if (lease?.owner === owner) return true;
    } catch (error) {
      if (!(error instanceof mongoose.mongo.MongoServerError) || error.code !== 11000) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
  return false;
}

async function transferSuperChat(senderId: string, input: z.infer<typeof superChatInput>, correlationId: string) {
  if (senderId === input.streamerId) throw Object.assign(new Error('self_transfer_not_allowed'), { status: 400 });

  const previous = await WalletTransaction.findOne({ idempotencyKey: input.idempotencyKey });
  if (previous) {
    const sender = await User.findById(senderId);
    return { transactionId: String(previous._id), balanceRupees: (sender?.walletBalancePaisa ?? 0) / 100, replayed: true };
  }

  const owner = randomUUID();
  const lockKey = `wallet:${senderId}`;
  if (!(await acquireLease(lockKey, owner))) throw Object.assign(new Error('wallet_busy'), { status: 409 });

  const session = await mongoose.startSession();
  try {
    let result: { transactionId: string; balanceRupees: number; replayed: boolean } | undefined;
    await session.withTransaction(async () => {
      const amountPaisa = rupeesToPaisa(input.amountRupees);
      const sender = await User.findOneAndUpdate(
        { _id: senderId, walletBalancePaisa: { $gte: amountPaisa } },
        { $inc: { walletBalancePaisa: -amountPaisa } },
        { new: true, session },
      );
      if (!sender) throw Object.assign(new Error('insufficient_balance'), { status: 409 });

      const receiver = await User.findByIdAndUpdate(
        input.streamerId,
        { $inc: { walletBalancePaisa: amountPaisa } },
        { new: true, session },
      );
      if (!receiver) throw Object.assign(new Error('streamer_not_found'), { status: 404 });

      const [transaction] = await WalletTransaction.create(
        [{ idempotencyKey: input.idempotencyKey, senderId, receiverId: input.streamerId, amountPaisa, message: input.message, correlationId }],
        { session },
      );
      await OutboxEvent.create(
        [{ type: 'wallet.superchat.committed', aggregateId: String(transaction._id), payload: { senderId, receiverId: input.streamerId, amountPaisa, message: input.message, correlationId } }],
        { session },
      );
      result = { transactionId: String(transaction._id), balanceRupees: sender.walletBalancePaisa / 100, replayed: false };
    });
    if (!result) throw new Error('transaction_aborted');
    return result;
  } finally {
    await session.endSession();
    await Lease.deleteOne({ _id: lockKey, owner });
  }
}

const app = express();
app.set('trust proxy', 1);
app.use(helmet());
app.use(cors({ origin: config.corsOrigins, credentials: true }));
app.use(express.json({ limit: '256kb' }));
app.use((req, res, next) => {
  const correlationId = req.header('x-correlation-id') ?? randomUUID();
  res.setHeader('x-correlation-id', correlationId);
  res.locals.correlationId = correlationId;
  next();
});

app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'identity-wallet', mongo: mongoose.connection.readyState === 1 }));
app.use('/api/auth', guardSessionRequest(config.corsOrigins));

app.post('/api/auth/register', async (req, res) => {
  const input = registerInput.parse(req.body);
  const user = await User.create({ ...input, passwordHash: await bcrypt.hash(input.password, 12), password: undefined });
  const refreshExpiresAt = await issueRefresh(req, res, user._id);
  res.status(201).json({ token: signToken(String(user._id), user.name), user: publicUser(user), refreshExpiresAt });
});

app.post('/api/auth/login', async (req, res) => {
  const input = loginInput.parse(req.body);
  const user = await User.findOne({ email: input.email.toLowerCase() });
  if (!user) return res.status(401).json({ error: 'invalid_credentials' });

  const rawUser = user.toObject ? user.toObject() : user;
  const storedHash = (user.passwordHash || (rawUser as any).password || (rawUser as any).hashedPassword || (rawUser as any).hash) as string | undefined;

  if (!storedHash || typeof storedHash !== 'string') {
    return res.status(401).json({ error: 'invalid_credentials' });
  }

  let isMatch = false;
  try {
    if (storedHash.startsWith('$2a$') || storedHash.startsWith('$2b$') || storedHash.startsWith('$2y$')) {
      isMatch = await bcrypt.compare(input.password, storedHash);
    } else {
      isMatch = input.password === storedHash;
    }
  } catch {
    isMatch = false;
  }

  if (!isMatch) return res.status(401).json({ error: 'invalid_credentials' });

  // Migrate legacy field to passwordHash if needed
  if (!user.passwordHash || !(storedHash.startsWith('$2a$') || storedHash.startsWith('$2b$'))) {
    user.passwordHash = await bcrypt.hash(input.password, 12);
    await user.save();
  }

  const refreshExpiresAt = await issueRefresh(req, res, user._id);
  res.json({ token: signToken(String(user._id), user.name), user: publicUser(user), refreshExpiresAt });
});

app.post('/api/auth/refresh', async (req, res) => {
  const session = await rotateRefresh(req, res, config.jwtSecret);
  if (!session) return res.status(401).json({ error: 'session_expired' });
  const user = await User.findById(session.userId);
  if (!user) { await revokeRefresh(req, res); return res.status(401).json({ error: 'session_expired' }); }
  res.json({ token: signToken(String(user._id), user.name), user: publicUser(user), refreshExpiresAt: session.expiresAt.toISOString() });
});

app.post('/api/auth/logout', async (req, res) => {
  await revokeRefresh(req, res);
  res.status(204).end();
});

app.get('/api/wallet', authenticate, async (req: AuthenticatedRequest, res) => {
  const user = await User.findById(req.userId);
  if (!user) return res.status(404).json({ error: 'user_not_found' });
  res.json({ balanceRupees: user.walletBalancePaisa / 100, currency: 'INR' });
});

app.post('/api/wallet/superchat', authenticate, async (req: AuthenticatedRequest, res) => {
  const input = superChatInput.parse(req.body);
  if (req.userId === input.streamerId) return res.status(400).json({ error: 'self_transfer_not_allowed' });
  res.status(201).json(await transferSuperChat(req.userId!, input, res.locals.correlationId));
});

app.post('/rpc', async (req, res) => {
  if (req.header('x-internal-key') !== config.internalKey) return res.status(401).json({ jsonrpc: '2.0', id: req.body?.id ?? null, error: { code: -32001, message: 'unauthorized' } });
  const rpcInput = z.object({ jsonrpc: z.literal('2.0'), id: z.union([z.string(), z.number()]), method: z.literal('wallet.transferSuperChat'), params: superChatInput.extend({ viewerId: z.string().min(1), correlationId: z.string().optional() }) }).parse(req.body);
  try {
    const result = await transferSuperChat(rpcInput.params.viewerId, rpcInput.params, rpcInput.params.correlationId ?? randomUUID());
    res.json({ jsonrpc: '2.0', id: rpcInput.id, result });
  } catch (error) {
    const typed = error as Error & { status?: number };
    res.status(typed.status ?? 500).json({ jsonrpc: '2.0', id: rpcInput.id, error: { code: -32000, message: typed.message } });
  }
});

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (error instanceof z.ZodError) return res.status(400).json({ error: 'validation_error', issues: error.issues });
  if (error instanceof mongoose.mongo.MongoServerError && error.code === 11000) return res.status(409).json({ error: 'already_exists' });
  const typed = error as Error & { status?: number };
  console.error(JSON.stringify({ level: 'error', service: 'identity-wallet', message: typed.message }));
  res.status(typed.status ?? 500).json({ error: typed.message || 'internal_error' });
});

async function sendBeacon() {
  try {
    await fetch(`${config.realtimeUrl}/internal/beacon`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-internal-key': config.internalKey },
      body: JSON.stringify({ nodeId: 'identity-wallet-1', service: 'identity-wallet', priority: 1, timestamp: Date.now() }),
      signal: AbortSignal.timeout(1_500),
    });
  } catch {
    // A missed beacon is expected during startup or a partition; the coordinator expires it.
  }
}

await mongoose.connect(config.mongoUri);
const server = app.listen(config.port, () => console.log(JSON.stringify({ level: 'info', service: 'identity-wallet', port: config.port })));
const beaconTimer = setInterval(sendBeacon, 5_000);
void sendBeacon();

async function shutdown() {
  clearInterval(beaconTimer);
  server.close();
  await mongoose.disconnect();
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
