import { randomUUID } from 'node:crypto';
import { v2 as cloudinary } from 'cloudinary';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import jwt from 'jsonwebtoken';
import mongoose, { Schema } from 'mongoose';
import multer from 'multer';
import { z } from 'zod';
import { cloudinaryAdaptiveSources, LamportClock } from './distributed.js';
import { readTurnConfig, rtcConfiguration } from './rtc.js';

const turnConfig = readTurnConfig(process.env);

const config = {
  port: Number(process.env.PORT ?? 4002),
  mongoUri: process.env.MONGODB_URI ?? 'mongodb://localhost:27017/loop?replicaSet=rs0',
  cloudName: process.env.CLOUDINARY_CLOUD_NAME ?? '',
  cloudinaryKey: process.env.CLOUDINARY_API_KEY ?? '',
  cloudinarySecret: process.env.CLOUDINARY_API_SECRET ?? '',
  corsOrigins: (process.env.CORS_ORIGINS ?? 'http://localhost:3000').split(','),
  internalKey: process.env.INTERNAL_SERVICE_KEY ?? 'local-internal-key',
  jwtSecret: process.env.JWT_SECRET ?? 'local-only-change-me',
  requireAuth: process.env.REQUIRE_AUTH === 'true',
  realtimeUrl: process.env.REALTIME_INTERNAL_URL ?? 'http://realtime-service:4003',
  publicRealtimeUrl: process.env.PUBLIC_REALTIME_URL ?? 'http://localhost:4003',
};

cloudinary.config({ cloud_name: config.cloudName, api_key: config.cloudinaryKey, api_secret: config.cloudinarySecret, secure: true });
const logicalClock = new LamportClock();

const streamSchema = new Schema(
  {
    roomId: { type: String, required: true, unique: true, index: true },
    creatorId: { type: String, required: true, index: true },
    creatorName: { type: String, default: 'Creator' },
    title: { type: String, required: true },
    description: { type: String, default: '' },
    sourceType: { type: String, enum: ['webcam', 'screen', 'upload'], required: true },
    status: { type: String, enum: ['scheduled', 'live', 'ended', 'processing', 'ready'], required: true, index: true },
    playbackUrl: { type: String, default: '' },
    cloudinaryPublicId: { type: String, default: '' },
    viewerCount: { type: Number, default: 0 },
    lastBeaconAt: { type: Date, default: Date.now },
    lamportTimestamp: { type: Number, required: true },
  },
  { timestamps: true },
);

const mediaOutboxSchema = new Schema(
  {
    type: { type: String, required: true },
    aggregateId: { type: String, required: true, index: true },
    payload: { type: Schema.Types.Mixed, required: true },
    lamportTimestamp: { type: Number, required: true },
    publishedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

const Stream = mongoose.model('Stream', streamSchema);
const MediaOutbox = mongoose.model('MediaOutbox', mediaOutboxSchema);

const createLiveInput = z.object({
  creatorId: z.string().min(1),
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().max(1000).default(''),
  sourceType: z.enum(['webcam', 'screen']),
});
const beaconInput = z.object({ viewerCount: z.number().int().min(0).default(0), remoteLamport: z.number().int().min(0).optional() });
const uploadMetaInput = z.object({ creatorId: z.string().min(1), title: z.string().trim().min(3).max(120), description: z.string().max(1000).default('') });

type CreatorRequest = Request & { userId?: string; creatorName?: string };

function authenticateCreator(req: CreatorRequest, res: Response, next: NextFunction) {
  const token = req.header('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token && !config.requireAuth) return next();
  if (!token) return res.status(401).json({ error: 'missing_token' });
  try {
    const payload = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload;
    req.userId = String(payload.sub);
    req.creatorName = typeof payload.name === 'string' ? payload.name : 'Creator';
    next();
  } catch {
    res.status(401).json({ error: 'invalid_token' });
  }
}

function serializeStream(stream: InstanceType<typeof Stream>) {
  return {
    id: String(stream._id),
    roomId: stream.roomId,
    creatorId: stream.creatorId,
    creatorName: stream.creatorName,
    title: stream.title,
    description: stream.description,
    sourceType: stream.sourceType,
    status: stream.status,
    playbackUrl: stream.playbackUrl,
    viewerCount: stream.viewerCount,
    lastBeaconAt: stream.lastBeaconAt,
    lamportTimestamp: stream.lamportTimestamp,
    createdAt: stream.createdAt,
  };
}

async function uploadBuffer(buffer: Buffer, title: string) {
  if (!config.cloudName || !config.cloudinaryKey || !config.cloudinarySecret) {
    throw Object.assign(new Error('cloudinary_not_configured'), { status: 503 });
  }
  return await new Promise<{ secure_url: string; public_id: string }>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { resource_type: 'video', folder: 'loop/videos', display_name: title, eager_async: true, eager: [{ streaming_profile: 'hd', format: 'm3u8' }] },
      (error, result) => {
        if (error || !result) reject(error ?? new Error('cloudinary_upload_failed'));
        else resolve({ secure_url: result.secure_url, public_id: result.public_id });
      },
    );
    stream.end(buffer);
  });
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 100 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => callback(null, /^video\/(mp4|webm|quicktime)$/.test(file.mimetype)),
});

const app = express();
app.set('trust proxy', 1);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: config.corsOrigins, credentials: true }));
app.use(express.json({ limit: '512kb' }));
app.use((req, res, next) => {
  res.setHeader('x-correlation-id', req.header('x-correlation-id') ?? randomUUID());
  next();
});

app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'media', mongo: mongoose.connection.readyState === 1, cloudinaryConfigured: Boolean(config.cloudName) }));

app.get('/api/streams', async (req, res) => {
  const status = req.query.status ? String(req.query.status) : undefined;
  const streams = await Stream.find(status ? { status } : {}).sort({ createdAt: -1 }).limit(50);
  res.json({ items: streams.map(serializeStream) });
});

app.get('/api/streams/:id', async (req, res) => {
  const stream = await Stream.findById(req.params.id);
  if (!stream) return res.status(404).json({ error: 'stream_not_found' });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ ...serializeStream(stream), ...(stream.status === 'live' ? { rtcConfiguration: rtcConfiguration(turnConfig) } : {}) });
});

app.post('/api/streams/live', authenticateCreator, async (req: CreatorRequest, res) => {
  const input = createLiveInput.parse(req.body);
  if (req.userId && req.userId !== input.creatorId) return res.status(403).json({ error: 'creator_mismatch' });
  const lamportTimestamp = logicalClock.tick();
  const roomId = randomUUID();
  const stream = await Stream.create({ ...input, creatorName: req.creatorName, roomId, status: 'live', lamportTimestamp });
  await MediaOutbox.create({ type: 'stream.started', aggregateId: String(stream._id), payload: { roomId, creatorId: input.creatorId }, lamportTimestamp });
  res.status(201).json({
    stream: serializeStream(stream),
    signalingUrl: config.publicRealtimeUrl,
    rtcConfiguration: rtcConfiguration(turnConfig),
  });
});

app.post('/api/streams/:id/beacon', authenticateCreator, async (req: CreatorRequest, res) => {
  const input = beaconInput.parse(req.body);
  const existing = await Stream.findById(req.params.id);
  if (!existing) return res.status(404).json({ error: 'stream_not_found' });
  if (req.userId && existing.creatorId !== req.userId) return res.status(403).json({ error: 'creator_mismatch' });
  const lamportTimestamp = logicalClock.tick(input.remoteLamport);
  const stream = await Stream.findByIdAndUpdate(req.params.id, { $set: { lastBeaconAt: new Date(), viewerCount: input.viewerCount, lamportTimestamp } }, { new: true });
  res.json({ accepted: true, lamportTimestamp });
});

app.post('/api/streams/:id/end', authenticateCreator, async (req: CreatorRequest, res) => {
  const existing = await Stream.findById(req.params.id);
  if (!existing) return res.status(404).json({ error: 'stream_not_found' });
  if (req.userId && existing.creatorId !== req.userId) return res.status(403).json({ error: 'creator_mismatch' });
  const lamportTimestamp = logicalClock.tick(Number(req.body?.remoteLamport ?? 0));
  const stream = await Stream.findByIdAndUpdate(req.params.id, { $set: { status: 'ended', lamportTimestamp } }, { new: true });
  if (!stream) return res.status(404).json({ error: 'stream_not_found' });
  await MediaOutbox.create({ type: 'stream.ended', aggregateId: String(stream._id), payload: { roomId: stream.roomId }, lamportTimestamp });
  res.json(serializeStream(stream));
});

app.get('/api/streams/:id/manifest', async (req, res) => {
  const stream = await Stream.findById(req.params.id);
  if (!stream) return res.status(404).json({ error: 'stream_not_found' });
  res.json({ streamId: String(stream._id), live: stream.status === 'live', sources: stream.playbackUrl ? cloudinaryAdaptiveSources(stream.playbackUrl) : [], signalingUrl: config.publicRealtimeUrl, roomId: stream.roomId });
});

app.post('/api/media/signature', authenticateCreator, (req, res) => {
  if (!config.cloudinarySecret) return res.status(503).json({ error: 'cloudinary_not_configured' });
  const timestamp = Math.floor(Date.now() / 1000);
  const params = { timestamp, folder: 'loop/videos' };
  res.json({ timestamp, folder: params.folder, cloudName: config.cloudName, apiKey: config.cloudinaryKey, signature: cloudinary.utils.api_sign_request(params, config.cloudinarySecret) });
});

app.post('/api/media/upload', authenticateCreator, upload.single('video'), async (req: CreatorRequest, res) => {
  if (!req.file) return res.status(400).json({ error: 'video_file_required' });
  const meta = uploadMetaInput.parse(req.body);
  if (req.userId && req.userId !== meta.creatorId) return res.status(403).json({ error: 'creator_mismatch' });
  const lamportTimestamp = logicalClock.tick();
  const uploading = await Stream.create({ ...meta, creatorName: req.creatorName, roomId: randomUUID(), sourceType: 'upload', status: 'processing', lamportTimestamp });
  const uploaded = await uploadBuffer(req.file.buffer, meta.title);
  uploading.playbackUrl = uploaded.secure_url;
  uploading.cloudinaryPublicId = uploaded.public_id;
  uploading.status = 'ready';
  uploading.lamportTimestamp = logicalClock.tick();
  await uploading.save();
  await MediaOutbox.create({ type: 'media.ready', aggregateId: String(uploading._id), payload: { playbackUrl: uploaded.secure_url }, lamportTimestamp: uploading.lamportTimestamp });
  res.status(201).json(serializeStream(uploading));
});

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (error instanceof z.ZodError) return res.status(400).json({ error: 'validation_error', issues: error.issues });
  if (error instanceof multer.MulterError) return res.status(400).json({ error: error.code, message: error.message });
  const typed = error as Error & { status?: number };
  console.error(JSON.stringify({ level: 'error', service: 'media', message: typed.message }));
  res.status(typed.status ?? 500).json({ error: typed.message || 'internal_error' });
});

async function sendBeacon() {
  try {
    await fetch(`${config.realtimeUrl}/internal/beacon`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-internal-key': config.internalKey }, body: JSON.stringify({ nodeId: 'media-1', service: 'media', priority: 2, timestamp: Date.now() }), signal: AbortSignal.timeout(1_500) });
  } catch { /* beacon expiry drives failure detection */ }
}

await mongoose.connect(config.mongoUri);
const server = app.listen(config.port, () => console.log(JSON.stringify({ level: 'info', service: 'media', port: config.port })));
const beaconTimer = setInterval(sendBeacon, 5_000);
const staleStreamTimer = setInterval(async () => {
  const cutoff = new Date(Date.now() - 30_000);
  await Stream.updateMany({ status: 'live', lastBeaconAt: { $lt: cutoff } }, { $set: { status: 'ended', lamportTimestamp: logicalClock.tick() } });
}, 10_000);
void sendBeacon();

async function shutdown() {
  clearInterval(beaconTimer);
  clearInterval(staleStreamTimer);
  server.close();
  await mongoose.disconnect();
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
