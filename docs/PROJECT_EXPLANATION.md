# Loop — Formal Project Explanation

## 1. Project title

**Loop: A Distributed Multimedia Streaming and Real-Time Interaction Platform**

## 2. Abstract

Loop is a web-based multimedia platform in which registered users can broadcast a webcam or screen, upload recorded video, watch available streams, participate in live chat, and send paid-highlight “Super Chat” messages using a demonstration wallet initialized with ₹500. The system is divided into three backend microservices deployed on three separate AWS EC2 instances (`t3.small`). They communicate through HTTP/JSON-RPC, Socket.IO, shared replicated data, and periodic beacons. Live browser media uses WebRTC, while Cloudinary stores uploaded video. The persistence tier is backed by a distributed MongoDB replica set (managed via MongoDB Atlas or self-hosted across EC2 nodes).

Infrastructure is declared in Terraform. Docker packages the frontend and services, Docker Hub stores deployment images, and Ansible configures instances through AWS Systems Manager, avoiding manual SSH access. An Application Load Balancer routes paths to the correct service and CloudFront supplies the public HTTPS endpoint.

## 3. Problem statement and objectives

The project addresses the problem of combining latency-sensitive live media, real-time chat, identity, virtual payments, durable records, and automated multi-node deployment. Its objectives are:

- provide webcam, screen-sharing, and uploaded-video workflows;
- support real-time creator/viewer chat and highlighted paid messages;
- divide responsibility across independently running services;
- demonstrate logical event ordering, RPC, P2P communication, failure detection, mutual exclusion, transactions, replication, and fault-handling patterns;
- deploy reproducibly without manually configuring EC2 instances.

## 4. System architecture

```text
Browser
  │ HTTPS
  ▼
CloudFront
  │ HTTP origin
  ▼
Application Load Balancer
  ├── /api/auth, /api/wallet, /rpc ──► EC2 1: Identity & Wallet :4001
  ├── /api/streams, /api/media ──────► EC2 2: Media :4002
  ├── /api/chat, /socket.io ─────────► EC2 3: Realtime :4003
  └── other paths ───────────────────► EC2 2: Frontend :3000

Database: MongoDB Atlas (Distributed 3-node Replica Set / Fallback EC2 Replica Set)
All services connect via MONGODB_URI injected from .env / deployment configuration.

Broadcaster browser ═══ WebRTC media ═══ Viewer browser(s)
                     Socket.IO signaling
Uploaded videos ───────── Cloudinary
```

### Service responsibilities

**Identity and Wallet service:** registration, password hashing, login, short-lived JWT access tokens, rotating refresh sessions, wallet balances, Super Chat transfers, distributed lease records, transaction records, and outbox records.

**Media service:** creation and lifecycle of webcam/screen streams, creator heartbeat updates, stale-stream expiry, signed/uploaded Cloudinary media, playback manifests, and media event records.

**Realtime service:** Socket.IO rooms, persisted chat history, presence, WebRTC offer/answer/ICE signaling, Super Chat orchestration through wallet RPC, logical timestamps, beacon registry, snapshots, and a circuit breaker around wallet calls.

## 5. Main functional flow

### Authentication

Registration creates a user with a ₹500 balance and a bcrypt password hash. Login returns a short-lived JWT and sets an HTTP-only refresh cookie. The client refreshes an expiring access token automatically. Refresh tokens rotate, consumed-token reuse revokes the session family, and expired/invalid sessions cause automatic logout. The cookie is not exposed to browser JavaScript.

### Live broadcast

The creator selects webcam or screen capture. The media service creates a live stream and room ID. The creator joins the corresponding Socket.IO room as broadcaster. When a viewer joins, the creator produces a separate WebRTC offer for that viewer; SDP answers and ICE candidates pass through the realtime service. Live media takes a direct browser connection when possible, or passes through an authenticated TURN relay when direct connectivity fails. The relay runs alongside the realtime service on EC2; the Node service still handles signalling rather than video packets. Creator and viewer can use different networks.

This is a one-to-many broadcaster fan-out of peer connections. It is suitable for a classroom demonstration or a small audience, but creator upload consumption grows roughly with the number of viewers. A production large-audience design would use an SFU or transcoding/CDN pipeline. TURN solves connectivity problems; it does not remove the creator's per-viewer upload cost.

### Uploaded video

The authenticated creator submits metadata and a video. The media service creates a processing record, uploads the content to Cloudinary, stores the returned secure URL and public ID, and marks it ready. Viewers receive a playback manifest. The current player uses the stored media source; generated transformation URLs demonstrate adaptive-source preparation but do not constitute a full adaptive streaming player.

### Chat and Super Chat

An authenticated socket joins a stream room. Normal chat is persisted to MongoDB before broadcast. On joining, the user receives recent history. For Super Chat, realtime validates the room and creator, then sends a JSON-RPC request to the wallet service with correlation and idempotency keys. The wallet service atomically debits the viewer, credits the creator, stores the transaction, and stores an outbox record in a MongoDB transaction. Realtime then persists and broadcasts the highlighted message.

The idempotency key prevents repeating the wallet transfer when a request is retried. However, the wallet transaction and chat insertion occur in different services, so the whole cross-service flow is not one global transaction. The outbox is recorded, but there is currently no independent publisher that drains it to a broker. Therefore the correct claim is transactional wallet integrity plus retry-aware chat orchestration—not universal exactly-once delivery.

## 6. Distributed-system concepts implemented

### Communication

- HTTP/REST connects browsers to APIs.
- JSON-RPC performs the realtime-to-wallet Super Chat operation.
- Socket.IO provides bidirectional chat, presence, and signaling.
- WebRTC provides peer-to-peer multimedia transport.
- MongoDB drivers communicate with a replica set.

Socket.IO preserves event order on a connection, but its default arrival guarantee is at-most-once. Persisting chat before emission and loading recent history improves recovery, but Loop does not keep a client offset and replay every missed event. It must not be described as complete at-least-once chat delivery.

### Lamport and vector clocks

Realtime maintains a Lamport clock and vector state per room. On an incoming chat event it merges the supplied state, advances its logical time, and stores timestamps with the message. The media service also advances a Lamport clock for lifecycle events. This demonstrates causal metadata and deterministic database ordering.

The room clocks are in process memory and browsers currently send limited vector state. They reset when realtime restarts. Thus this is an implemented teaching demonstration, not a durable cluster-wide causal consistency protocol.

### Failure detection and beacon protocol

Identity and media send a beacon every five seconds to realtime. Realtime records its own beacon, marks observations unhealthy after fifteen seconds, and reports the highest-priority healthy node as coordinator. Media creator beacons also allow a background task to end abandoned live sessions.

This implements heartbeat-based failure suspicion and priority-based coordinator observation. It does not perform a complete Bully/Ring election or consensus: the registry is centralized in realtime, and it cannot elect a replacement for itself when realtime is unavailable.

### Mutual exclusion and concurrency control

Wallet operations use a MongoDB-backed expiring lease for a logical wallet pair before opening the database transaction. The lease uses atomic conditional update and has a timeout so abandoned ownership eventually clears. The transaction then enforces the monetary invariant atomically. This is a practical database-mediated distributed lock, not an implementation of Lamport, Ricart–Agrawala, or Lodha–Kshemkalyani message-based mutual exclusion. It does not claim strict fairness or fencing tokens.

### Transactions, idempotency, and outbox pattern

MongoDB transactions group sender debit, receiver credit, ledger entry, and outbox entry. A unique idempotency key makes a replay return the existing transfer rather than charging again. Correlation IDs connect the RPC and stored records. These patterns address retry ambiguity and partial failure.

### Circuit breaker

The realtime service counts wallet RPC failures. After three failures it temporarily rejects new calls for ten seconds, preventing repeated pressure on an unhealthy dependency. After the interval it permits calls again. This is a small circuit-breaker implementation; it is not a full library-grade half-open single-probe design.

### Replication and fault tolerance

The architecture supports two database deployment modes:
1. **Managed MongoDB Atlas (Production & Course Assessment)**: A dedicated 3-node cloud replica set. One primary accepts writes and secondaries replicate its oplog. Automated failover elects a new primary upon node failure with majority quorum (`w: majority`). Decoupling the database from the EC2 compute nodes ensures that application restarts, upgrades, or scaling operations never compromise persistent user data or transactions.
2. **Local EC2 Replica Set (Offline Fallback)**: Runs one MongoDB container on each EC2 instance communicating across private VPC IPs. Appropriate for self-contained, air-gapped demonstration without external cloud services.

### Global-state observation

The chat snapshot endpoint combines message count, connected sockets, in-memory clocks, beacon state, and capture time. It is useful observability, but queries are made sequentially while the system continues changing. It is not the Chandy–Lamport marker algorithm and does not record in-transit channel messages; therefore it is not claimed as a consistent global cut.

## 7. Deployment and DevOps architecture

Terraform provisions the VPC, two public subnets, routing, security groups, IAM roles, Systems Manager access, encrypted S3 transfer storage for Ansible, secure SSM parameters, three launch templates (`t3.small`), three fixed-size Auto Scaling Groups, ALB target groups and path rules, and CloudFront. Each backend has its own EC2 instance; the frontend shares the media instance.

The deployment workflow reads Terraform outputs, builds Docker images, discovers live ASG instances, automatically detects the MongoDB Atlas connection from `.env`, generates Ansible inventory and variables, and executes Ansible via AWS Systems Manager. When Atlas is used, Ansible automatically stops local database containers to allocate maximum memory to the microservices.

Infrastructure and configuration responsibilities are deliberately separated:

- **Terraform:** desired AWS resources and network topology.
- **Docker:** immutable application packaging.
- **Docker Hub:** image distribution.
- **Ansible:** operating-system and container configuration.
- **Systems Manager:** keyless management channel.
- **CloudFront + ALB:** public HTTPS entry and service routing.

The ASGs are presently fixed at one instance each (`min = desired = max = 1`), so they provide desired-instance replacement rather than horizontal application scaling. A replacement instance requires the deployment workflow to configure it and reconcile MongoDB membership.

## 8. Security measures

- bcrypt password hashes; passwords are never stored directly;
- short-lived signed access tokens and rotating HTTP-only refresh sessions;
- origin checks and explicit session headers for refresh operations;
- internal service key for protected RPC and beacon endpoints;
- validation through schemas and request-size limits;
- Helmet security headers and explicit CORS origins;
- AWS secrets stored as encrypted SSM parameters;
- no inbound SSH rule; Ansible uses Systems Manager;
- service ports accept ALB traffic, while MongoDB accepts only traffic between service nodes;
- encrypted EC2 root volumes and encrypted/private Ansible transfer bucket.

For a production system, add MongoDB authentication and TLS, CloudFront-to-origin HTTPS, WAF/rate limiting, managed secret rotation, audit logging, backup restoration tests, least-privilege refinement, and TURN-over-TLS coverage for networks that permit only HTTPS.

## 9. Syllabus coverage matrix

| Syllabus concept | Project evidence | Coverage |
|---|---|---|
| Distributed architectures/middleware | three microservices, ALB, APIs, database driver | implemented |
| RPC | JSON-RPC wallet transfer | implemented |
| Message-oriented communication | Socket.IO events and persisted chat | implemented, no external broker |
| Stream/P2P/WebRTC | webcam/screen browser fan-out and signaling | implemented |
| Names/addresses | room IDs, user/stream IDs, ALB paths, service URLs | implemented |
| Fault tolerance | timeouts, health checks, breaker, replica set, ASGs | implemented with demo limits |
| Lamport/vector clocks | per-room/message and media event metadata | teaching implementation |
| Global state | observability snapshot only | partial; not Chandy–Lamport |
| Election/beacon | timeout registry and priority coordinator view | partial; not full election/consensus |
| Mutual exclusion | MongoDB lease around wallet pair | practical implementation, not LK |
| Distributed web/object ideas | web APIs and service contracts | implemented conceptually |
| Serverless, Hadoop, Kubernetes, blockchain | explained in study notes | not implemented |

## 10. Testing and validation

The project has been validated through TypeScript compilation, linting, service unit tests, Docker builds and health checks, and browser automation. End-to-end tests cover registration/login, synthetic webcam WebRTC between creator and viewer, chat from both roles, Super Chat wallet transfer, uploaded media, access-token refresh, refresh replay revocation, cross-tab logout, and creator token renewal without terminating an active stream.

## 11. Limitations and future scope

- add an SFU for larger live audiences;
- implement HLS/DASH transcoding and true adaptive playback;
- add a message broker plus outbox dispatcher and consumer deduplication;
- persist/reconstruct logical clock state if durable causal metadata is required;
- implement a genuine distributed election or consensus protocol across replicated realtime nodes;
- add fenced locks or redesign wallet serialization around database invariants;
- use private subnets, NAT/VPC endpoints, TLS internally, managed DNS, and a production database strategy;
- add observability with centralized metrics, traces, logs, alarms, and request correlation;
- change fixed ASG size and introduce a shared Socket.IO adapter before horizontal realtime scaling.

## 12. Viva summary

Loop qualifies as a distributed system because autonomous processes run on separate machines, communicate over a network, execute concurrently, maintain replicated data, and can fail independently. The strongest project demonstrations are service decomposition, RPC, WebRTC signaling and P2P media, real-time persisted chat, transactional/idempotent wallet transfers, logical timestamps, beacon-based failure suspicion, MongoDB replication, and automated infrastructure/configuration. Its most important engineering lesson is that distribution makes failure and ordering explicit: timeouts, retries, deduplication, health detection, consistency boundaries, and honest guarantees matter as much as the happy-path features.

