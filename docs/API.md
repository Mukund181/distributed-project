# API and event contract

All production HTTP routes are reached through the ALB. JSON requests use `Content-Type: application/json`. Authenticated routes use `Authorization: Bearer <JWT>`. Internal routes require `x-internal-key`. Clients may send `x-correlation-id`; otherwise the service creates one.

## Identity and wallet service

All `/api/auth/*` requests require `X-Loop-Session: 1`; browser clients must use `credentials: 'include'`. Only configured CORS origins can perform browser session requests. Responses are `Cache-Control: no-store`.

Access JWTs last 15 minutes. Login and registration also set a seven-day, host-only HttpOnly `loop_refresh` cookie scoped to `/api/auth` (SameSite=Lax, Secure for HTTPS). MongoDB stores only token hashes. Each refresh rotates the token without extending the original seven-day expiry; reuse of an old token revokes that refresh session. A valid access JWT may remain usable until its 15-minute expiry after logout.

The client refreshes shortly before access-token expiry, retries authenticated HTTP requests once on 401, and coordinates refresh across tabs with Web Locks. Invalid/expired refresh sessions clear local login and redirect to sign-in. Network errors do not log the user out. Existing logins from before this feature require one new sign-in to receive a refresh cookie.

Rotation has a five-second retry grace for the immediately previous token, to recover an interrupted page navigation or simultaneous cookie requests. Such a retry receives the same replacement token, without extending session expiry. Older-token reuse, or previous-token reuse outside that grace, revokes the refresh session.

- `POST /api/auth/register` — `{name,email,password}`; returns JWT and user with initial `walletBalanceRupees: 500`.
- `POST /api/auth/login` — `{email,password}`; returns JWT and user.
- `POST /api/auth/refresh` — rotates the refresh cookie; returns `{token,user,refreshExpiresAt}`, or 401 when the refresh session is invalid/expired.
- `POST /api/auth/logout` — revokes the refresh session and clears its cookie; returns 204.
- `GET /api/wallet` — current INR wallet balance.
- `POST /api/wallet/superchat` — `{streamerId,amountRupees,message,idempotencyKey}`; transactional debit/credit.
- `POST /rpc` — internal JSON-RPC 2.0 method `wallet.transferSuperChat`.
- `GET /health` — ALB/container health.

## Media service

- `GET /api/streams?status=live` — newest streams.
- `POST /api/streams/live` — `{creatorId,title,description,sourceType}`; returns stream, room and ICE configuration.
- `GET /api/streams/:id` — stream details; live streams include fresh `rtcConfiguration` with STUN and, when configured, temporary TURN credentials. This response is not cached. The TURN shared secret is never returned.
- `POST /api/streams/:id/beacon` — `{viewerCount,remoteLamport}`.
- `POST /api/streams/:id/end` — ends a live session.
- `GET /api/streams/:id/manifest` — WebRTC room or adaptive Cloudinary sources.
- `POST /api/media/signature` — short-lived direct-upload signature.
- `POST /api/media/upload` — multipart `video`, `creatorId`, `title`, `description`.
- `GET /health` — includes MongoDB and Cloudinary configuration state.

## Realtime HTTP and Socket.IO

- `GET /api/chat/rooms/:roomId/messages` — durable ordered history.
- `GET /api/chat/rooms/:roomId/snapshot` — operational room and service-state snapshot.
- `POST /internal/beacon` — internal service failure-detector beacon.
- `GET /health` — MongoDB and elected coordinator state.

Client-to-server events:

- `auth:update` — `{token}`; renews the current user's socket authentication without interrupting WebRTC peers. Authenticated sockets disconnect when their access token expires if not renewed.

- `room:join` — `{roomId,displayName}`; acknowledgement contains history and peer IDs.
- `chat:message` — `{roomId,displayName,content,remoteLamport,vectorClock}`.
- `chat:superchat` — message fields plus `{streamerId,amountRupees,idempotencyKey}`.
- `webrtc:offer`, `webrtc:answer`, `webrtc:ice` — `{targetSocketId,roomId,data}`.

Server-to-client events:

- `chat:message` — durable message with Lamport and vector timestamps.
- `presence:joined`, `presence:left` — peer discovery.
- `webrtc:offer`, `webrtc:answer`, `webrtc:ice` — forwarded signaling with `fromSocketId`.
- `cluster:state` — current healthy/suspected nodes and elected coordinator.
