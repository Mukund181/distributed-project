# Architecture

Loop has a React frontend and three backend services behind one AWS Application Load Balancer. CloudFront is the public HTTPS entry point. A distributed MongoDB replica set (managed via **MongoDB Atlas** in production, or an optional self-hosted 3-node replica set on EC2) stores application records, Cloudinary stores uploaded video, and browser peers carry live audio/video through WebRTC.

## Service boundaries

- **Identity and wallet:** owns users, password hashes, JWT creation, wallet balances, the transaction ledger, and Super Chat transfers.
- **Media:** owns streams, upload metadata, Cloudinary integration, playback manifests, and live-session expiry.
- **Realtime:** owns durable chat, room presence, WebRTC signalling, service health observations, and wallet-service isolation.

Each service has its own Docker image, port, ALB target group, EC2 launch template, and Auto Scaling Group (`t3.small` instances). The frontend has a separate image and target group but shares the media EC2 instance so the baseline remains three instances. Database operations connect to the distributed MongoDB replica set via URI injected at deployment.

## Super Chat flow

```mermaid
sequenceDiagram
  participant V as Viewer
  participant R as Realtime
  participant W as Identity/Wallet
  participant D as MongoDB
  V->>R: chat:superchat + idempotency key
  R->>W: wallet.transferSuperChat (JSON-RPC)
  W->>D: acquire expiring wallet lease
  W->>D: debit + credit + ledger + outbox transaction
  D-->>W: commit
  W-->>R: transaction ID + balance
  R->>D: save ordered chat event
  R-->>V: broadcast message + acknowledgement
```

The transfer is retry-safe. A repeated idempotency key returns the existing transaction instead of charging the viewer twice. Amounts are converted to integer paisa before storage.

## Live media flow

```mermaid
sequenceDiagram
  participant C as Creator
  participant M as Media
  participant R as Realtime
  participant V as Viewer
  C->>M: create live stream
  M-->>C: stream ID + room ID + ICE settings
  C->>R: join room
  V->>R: join room
  R-->>C: viewer joined
  C->>R: WebRTC offer
  R-->>V: forwarded offer
  V->>R: answer + ICE candidates
  R-->>C: forwarded signalling
  C-->>V: encrypted WebRTC media
```

The creator sends a lightweight stream heartbeat while live. If it disappears, the media service marks the abandoned session as ended. Uploaded videos take a separate path through Cloudinary and are returned as playback sources.

## Ordering and service health

Realtime events carry a monotonically advancing logical timestamp and a per-node version map. This gives chat a stable display order when messages arrive from different clients or nodes. The state remains backend metadata; the product UI only shows normal chat messages.

Each service sends a periodic health signal to realtime. Missing signals become suspected failures after a timeout, and the remaining healthy service with the highest configured priority becomes the observable coordinator. ALB health checks remove unhealthy targets, while the ASGs replace failed EC2 capacity.

## Data and failure boundaries

- Wallet debit, credit, ledger, and outbox writes commit in one MongoDB transaction.
- Chat delivery is at-least-once; event IDs allow client de-duplication.
- The media service is the single writer for stream lifecycle state.
- Uploaded video bytes live in Cloudinary; MongoDB stores their identifiers and URLs.
- Internal wallet calls have a timeout and circuit breaker so normal chat can survive a wallet outage.
- Correlation IDs cross HTTP and JSON-RPC boundaries for tracing.

The services share the distributed MongoDB replica set but use separate collections and do not import each other's models. In production, decoupling the database tier to **MongoDB Atlas** provides high-availability primary election and replication without competing for compute/memory on the application EC2 instances.

## Core Distributed Systems Concepts Implemented

1. **Logical Clocks (Lamport Timestamps)**: Total causal event ordering for chat across concurrent clients and nodes (`tick(received)`).
2. **Vector Clocks**: Multi-node version vectors tracking per-node causality and concurrent updates (`merge(remote)`).
3. **Failure Detection & Coordinator Election**: Periodic beacon heartbeats (`BeaconRegistry`) with timeout-based failure suspicion and priority-based coordinator election (Bully Algorithm principles).
4. **Distributed Mutual Exclusion (Expiring Leases)**: Time-bounded lease locks (`acquireLease`) with TTL to prevent concurrent double-spend race conditions without deadlocking on crashes.
5. **Idempotency & Exactly-Once Semantics**: Client idempotency keys ensuring duplicate Super Chat submissions or network retries do not double-debit.
6. **Fault Isolation (Circuit Breaker Pattern)**: Realtime chat service wraps wallet JSON-RPC calls in a `CircuitBreaker`, preventing wallet downtime from cascading into chat outages.
7. **Transactional Outbox Pattern**: Atomic multi-document transactions commit balance updates and outbox events simultaneously.
8. **Decentralized Media (WebRTC Mesh)**: Peer-to-peer audio/video data channels with server-assisted signalling.

## Scaling limits

The current WebRTC mesh is intended for small live rooms. Large broadcasts should use an SFU such as LiveKit or mediasoup. Realtime scale beyond one active node also needs a shared Socket.IO adapter so room events fan out across replicas.
