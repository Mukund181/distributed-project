# Loop: Project Viva Guide

Complete presentation speech, implementation explanations, and project questions with answers

Prepared from the source code in distributed-project and checked against its deployment configuration. Source review date: 29 October 2026. This guide describes the implementation present in the repository; it does not certify the current state of a live AWS deployment.

## Part A. Complete project presentation speech

Good morning. The title of my project is **Loop: A Distributed Multimedia Streaming and Real-Time Interaction Platform**. It allows users to broadcast their webcam or screen, upload recorded videos, watch streams, participate in live chat, and send highlighted Super Chat messages through a demonstration wallet.

The problem addressed by this project is the coordination of several operations with different requirements. Live audio and video require low delay. Chat requires prompt delivery and stored history. Wallet transfers require correctness even when requests are concurrent or repeated. Authentication must work across services, and the application should remain manageable when its components run on different machines.

To address these requirements, the backend is divided into three services: identity and wallet, media, and realtime. They are independently running processes with separate responsibilities and Docker images. The baseline AWS configuration places each backend on a separate EC2 instance. The frontend shares the media instance, so the configured application deployment uses three instances. The services communicate over network interfaces and use MongoDB for persistent records.

The identity and wallet service handles registration, login, access tokens, refresh sessions, balances, and Super Chat transfers. Each new account receives a demonstration balance of five hundred rupees. New passwords are hashed with bcrypt. The service issues a signed access token that expires after fifteen minutes and a rotating refresh session that lasts up to seven days. The refresh token is carried in an HTTP-only cookie.

The media service manages stream metadata and stream lifecycle. For live video, it creates a stream record and room identifier. For uploaded video, it sends the file to Cloudinary and stores the returned media URL and identifier. It also receives creator heartbeats so that an abandoned live session can eventually be marked as ended.

The realtime service manages Socket.IO connections, room membership, chat persistence, presence notifications, and WebRTC signaling. It also calls the wallet service when a viewer sends a Super Chat. These responsibilities are separated so that ordinary chat does not require a successful wallet call.

The project uses several forms of communication. Browser API requests use HTTP. The realtime service invokes the wallet operation using JSON-RPC over HTTP. Socket.IO carries chat events and signaling messages. WebRTC carries live audiovisual media between the creator and viewer browsers. These communication mechanisms are selected according to the operation rather than forcing every feature through one protocol.

The live broadcast flow begins when the creator selects a camera or screen. The browser captures a media stream, and the media service creates the corresponding live-session record. The creator and viewers then join the same realtime room. The creator sends a WebRTC offer to each viewer through the signaling service. The viewer returns an answer, and both sides exchange ICE candidates. Once a connection is established, the media travels over the WebRTC connection. The signaling server arranges the connection; it does not carry the live video as Socket.IO messages.

The present topology is broadcaster-to-viewer fan-out. The creator maintains a separate peer connection for each viewer. This is appropriate for a small demonstration, but the creator's upload bandwidth grows with audience size. A larger deployment would require an SFU or a streaming distribution pipeline, together with TURN relay support for restrictive networks.

Normal chat is validated and stored in MongoDB before it is broadcast to the room. When a user joins, the service returns recent history. Chat records contain Lamport timestamps and vector-clock metadata. The Lamport receive rule is the maximum of the local counter and received counter, plus one. This allows a later event to be assigned a timestamp greater than the event it depends on. The vector-clock helper merges components by their maximum and increments the local component.

These clock mechanisms are demonstrations of logical ordering. They do not synchronize physical clocks. The clock state is currently kept in the realtime process's memory, and browser clients send empty vector maps. Therefore, the implementation should not be described as durable causal consistency across a replicated realtime cluster.

The Super Chat flow demonstrates a stronger consistency requirement. The viewer submits the message, amount, intended creator, and an idempotency key. Realtime checks the stream recipient and calls the identity and wallet service. That service obtains an expiring lease for the sender's wallet and executes a MongoDB transaction. The transaction conditionally debits the sender, credits the recipient, records the transfer, and inserts an outbox event. These database changes commit together or are aborted together.

Amounts are stored as integer paisa. For example, a fifty-rupee transfer is stored as five thousand paisa. The balance check is part of the database update, which prevents a successful debit when the sender lacks sufficient funds. The transaction record has a unique idempotency key, so an ordinary retry of a completed request can return the existing transaction rather than create another charge.

There is an important boundary to this guarantee. Wallet commit and chat insertion occur in separate steps. A failure after the wallet commits can prevent immediate display of the highlighted message. The repository records outbox events, but it does not include an independent outbox dispatcher. Thus, the implemented guarantee is atomic wallet updates with duplicate-transfer protection, while full recovery of the cross-service workflow remains future work.

Failure handling is demonstrated through timeouts, a circuit breaker, heartbeat observations, database replication options, and infrastructure health checks. The realtime-to-wallet call has a three-second timeout. After three consecutive call failures, the breaker rejects wallet calls for ten seconds before permitting calls again. This limits repeated pressure on a failing dependency.

Identity and media send service beacons every five seconds. Realtime marks an observation unhealthy after fifteen seconds and reports the highest-priority healthy service as coordinator. This demonstrates timeout-based suspicion and priority selection. It is a centralized observation mechanism, rather than a complete distributed Bully election. If realtime fails, its registry cannot independently elect its own replacement.

The project also exposes a room snapshot containing message count, connected clients, logical clocks, and observed service health. This is useful for monitoring. It is not a Chandy-Lamport snapshot because it does not record channel state or establish a consistent global cut.

For deployment, Terraform declares the AWS resources, Docker packages applications, and Ansible configures instances through AWS Systems Manager. CloudFront provides the public HTTPS entry point, and the Application Load Balancer routes requests by path to the appropriate service. The configured Auto Scaling Groups each have a minimum, desired, and maximum size of one. They can replace failed capacity, but the present configuration does not provide horizontal scaling or uninterrupted failover for each application service.

Loop qualifies as a distributed system because autonomous components communicate through a network, execute concurrently, and can fail independently. Its principal contribution is the integration of multimedia communication with service decomposition, remote invocation, persistent realtime interaction, transactional wallet operations, logical clocks, and explicit failure handling. The implementation also makes the boundaries of these mechanisms visible: replication is different from backup, logical ordering is different from physical time, and a successful local transaction is different from a completed distributed workflow. Thank you.

## Part B. Detailed project explanations

### 1. Scope and technology stack

Loop is a prototype multimedia application, not a real payment service. The initial INR 500 wallet credit is application data. There is no payment gateway, bank settlement, withdrawal mechanism, or external transfer of money in the code reviewed.

The frontend uses React and TypeScript with an App Router-style directory structure. The current package scripts use **Vinext/Vite** to build and **Wrangler/workerd** to run the generated frontend. Therefore, describing it simply as a conventional Next.js production server would be imprecise. The backend services use Node.js, Express, TypeScript, Mongoose, and validation through Zod. Socket.IO implements application events; browser WebRTC APIs implement live media connections.

MongoDB stores application records. Cloudinary stores uploaded video and supplies playback URLs. Docker provides packaging. Terraform describes AWS infrastructure. Ansible configures the hosts and containers through Systems Manager. Docker Hub image names are used by the current Terraform configuration.

### 2. Architecture and deployment boundaries

The public request path is browser, CloudFront, Application Load Balancer, and the selected application target. Identity and wallet use port 4001, media uses 4002, realtime uses 4003, and the frontend uses 3000. The ALB routes authentication and wallet paths to identity, stream and media paths to media, chat and Socket.IO paths to realtime, and remaining frontend requests to the frontend target.

CloudFront and ALB have different responsibilities. CloudFront is the public HTTPS distribution endpoint. The ALB performs HTTP path routing and target health checking. The supplied CloudFront configuration disables caching, so its presence should not be presented as evidence that dynamic application responses or live video are being cached. The configured CloudFront-to-ALB connection uses HTTP.

Each backend has one EC2 instance in its own fixed-size Auto Scaling Group. Independent groups separate replacement and deployment responsibilities, but there is still only one active instance for each service. A failed instance causes an interruption until capacity and application configuration recover. The bootstrap template prepares Python and Systems Manager; the Ansible deployment performs the application setup. Infrastructure replacement alone is therefore not evidence of complete application recovery.

Three database arrangements must be distinguished. Docker Compose runs a **single-member MongoDB replica set**, which supports transactions but does not survive loss of that member. The AWS fallback can run a three-member replica set across application instances. Deployment can instead supply a managed MongoDB URI and disable local MongoDB containers. The actual managed cluster topology and durability settings cannot be established from the repository alone.

### 3. Service ownership and shared data

Identity owns account, wallet, lease, transfer, and refresh-session logic. Media owns stream creation, upload records, playback metadata, and stream expiry. Realtime owns room interaction and chat records.

The services share a database deployment, and realtime directly reads the streams collection to check room availability and creator identity. Consequently, the implementation has logical service boundaries but not strict database-per-service isolation. A change to the stream schema can affect realtime. This coupling is acceptable to explain as a prototype design choice; a stronger boundary would expose an explicit stream-validation API or maintain a local view through events.

The important persistent records are users, wallet transactions, leases, wallet outbox events, refresh sessions, streams, media outbox events, and chat messages. Live peer connections and room clock objects reside in application memory. Uploaded video bytes are stored separately from database metadata.

### 4. Authentication and session lifecycle

Registration validates input, hashes the new password with bcrypt using cost 12, creates the account, issues a fifteen-minute JWT, and creates a refresh session. Other services verify JWT signatures using the shared signing secret. Authentication establishes the user's identity; authorization checks whether that user can perform the requested action, such as broadcasting a particular stream.

The refresh cookie is HTTP-only, has SameSite=Lax, and is marked secure for the relevant HTTPS request context. The database stores a hash of the refresh token. A refresh replaces the token and records the consumed hash. Reuse of a consumed token normally revokes the refresh session. A five-second grace path returns the same replacement token for a recently consumed predecessor, accommodating concurrent tabs or a response lost during navigation.

The frontend coordinates refresh through a shared in-flight promise and, where supported, the browser Web Locks API. It stores the access token and user data in localStorage. An HTTP-only refresh cookie limits direct JavaScript access to that cookie; it does not make localStorage access tokens immune to cross-site scripting.

The login handler includes migration compatibility for legacy password fields, including a plaintext comparison branch. New registrations use hashes, but it would be inaccurate to claim that every accepted historical record is already hashed. Media authentication also depends on REQUIRE_AUTH; the deployment service template enables it. Configuration is therefore part of the security behavior.

### 5. Live media and signaling

A browser media stream contains tracks, usually video and audio. The creator attaches these tracks to an RTCPeerConnection for each viewer. An SDP offer and answer describe session parameters such as available media and codecs. ICE candidates describe possible network paths. Signaling transports these descriptions; it is not itself the media transport.

The repository uses Socket.IO for signaling. A signaling message identifies the room and target socket. Realtime checks that both sockets belong to the same room and that video offers originate from a broadcaster. Room join validates the creator role against the stream record.

ICE candidates may arrive before the remote description. The createIceQueue helper buffers such candidates and applies them after the remote description has been installed. This addresses an asynchronous ordering race during connection establishment.

STUN servers are configured to assist with address discovery. No TURN relay is configured, so successful connections on a classroom LAN do not prove connectivity through every NAT or firewall. The audiovisual connection uses WebRTC media transport, not a WebRTC data channel; the code uses addTrack and ontrack, not RTCDataChannel.

For a creator sending a 2 Mbit/s stream to five viewers, approximate creator upload is 10 Mbit/s before overhead. An SFU would receive a stream from the creator and forward it to subscribers, reducing creator-side fan-out while introducing server bandwidth and deployment requirements.

### 6. Uploaded media and lifecycle

The upload endpoint accepts a single video through an in-memory multipart parser with a 100 MiB limit. It creates a processing record, uploads bytes to Cloudinary, saves the returned secure URL and public identifier, and changes status to ready. A failed upload can leave a processing record because a complete compensating cleanup workflow is not present.

The media helper can construct alternate-resolution Cloudinary URLs, and the upload request asks for asynchronous HLS preparation. However, the current viewer sets its video source to the stored playback URL. These components do not establish a complete adaptive bitrate player with bandwidth estimation and representation switching.

For live streams, the creator sends a heartbeat every ten seconds. The media service checks every ten seconds for records whose last heartbeat is older than thirty seconds and marks them ended. Detection therefore occurs after the threshold plus scheduling delay, rather than exactly thirty seconds after a failure. A slow network can also trigger expiry.

### 7. Normal chat and ordering

A chat sender must be authenticated and already joined to the room. Realtime validates content, advances the room clock, stores the message, broadcasts it, and acknowledges the request. Room join returns the most recent fifty messages, and the HTTP history endpoint supports a bounded query.

For a server Lamport counter of 7 and incoming remote timestamp 12, the next timestamp is max(7,12)+1 = 13. The vector helper first merges each supplied component by maximum, then increments the realtime node's component. Browsers currently submit empty vector maps, so the demonstrated vector metadata mainly describes local server progression rather than independent browser causality.

The receive rule does not establish consensus or an agreed total-order broadcast. Database history is sorted by Lamport timestamp with database ID as a tie-breaker. New viewer events are appended on arrival; concurrent database writes can complete in a different order from timestamp assignment. Clock state is not recovered from stored history on process restart. The complete UI path therefore does not guarantee a persistent global causal display order.

Socket.IO preserves event order on a connection for events that arrive, but its default delivery guarantee is at most once. Loop adds persistence, acknowledgements, reconnect, recent history, and client deduplication by event ID. It does not maintain a durable client offset and replay every missed event. Source: [Socket.IO delivery guarantees](https://socket.io/docs/v4/delivery-guarantees/).

### 8. Super Chat, transactions, and monetary invariants

The frontend creates an idempotency key and retains it when retrying the same stream, message, and amount after a failure. Realtime verifies that the stream is live or ready and that its creator matches the proposed recipient. It invokes wallet.transferSuperChat using a JSON-RPC envelope containing method, parameters, request ID, and correlation ID.

The wallet service rejects self-transfers and validates an integer rupee amount from 10 to 500. It checks for an existing transaction with the idempotency key. If none exists, it acquires a lease whose key is **wallet:senderId**. The lock covers the sender wallet; it is not a sender-recipient pair lock.

Within a MongoDB transaction, the sender update requires balance greater than or equal to the amount. The same transaction credits the receiver and creates the ledger and outbox records. With A = INR 500, B = INR 200, and a transfer of INR 50, the committed result is A = INR 450 and B = INR 250. Their total remains INR 700. If the receiver does not exist, the transaction aborts and the debit is not committed.

The unique idempotency index protects against two committed transaction records with the same key. It does not imply that every concurrent duplicate returns a successful replay: a duplicate can race past the initial lookup and later receive a uniqueness error. Also, the current lookup does not verify that a reused key has the same sender, recipient, amount, and message. A stronger contract would scope keys to a principal and compare an immutable request fingerprint.

Realtime checks for an existing chat message with the returned wallet transaction ID before inserting one. That field is not uniquely indexed, so concurrent check-then-insert requests can still produce duplicate chat records. Wallet debit protection and chat-message deduplication are separate guarantees.

### 9. Leases and why the transaction remains essential

The lease uses an atomic conditional update: acquire when the lease has expired or already belongs to the same owner. Ownership lasts five seconds, with acquisition attempted for up to two seconds. Releasing the lease matches both key and owner, preventing an old owner from deleting another owner's lease.

MongoDB's TTL index eventually removes expired records; TTL removal is not the exact moment at which ownership becomes invalid. The acquisition query explicitly examines expiresAt. There is no lease renewal or fencing token. If a process pauses longer than the lease period, another process may acquire the lease before the first resumes. A lease alone therefore cannot prove that a stale process is unable to write.

The database transaction, conditional balance predicate, unique index, and write-conflict handling are central to wallet correctness. The lease reduces contention. This is database-mediated coordination, not Lamport's request/reply/release mutual exclusion algorithm, and it does not guarantee first-come-first-served admission.

### 10. Outbox and failure boundaries

The wallet outbox record commits atomically with wallet state. Its purpose is to leave durable evidence that an event should eventually be published. Completing the pattern requires a dispatcher that reads unpublished events, publishes them, and marks progress, plus idempotent consumers because publication can be repeated after a crash.

No such dispatcher is present in this repository. Media also writes outbox-like records, but its stream update and event insertion are separate database operations rather than one transaction. The wallet and media outboxes therefore have different atomicity properties.

Consider a wallet commit followed by a realtime crash before chat insertion. Money has moved, but the highlighted message is absent. A retry with the same key may reconstruct the intended flow, but autonomous guaranteed repair is not implemented. An outbox consumer or reconciliation worker would provide that missing recovery path.

### 11. Failure observation, circuit breaking, and health

Service beacons contain node ID, service name, priority, and sender timestamp. The registry uses its own observation time for expiry, avoiding direct comparison of different machines' wall-clock timestamps. Priorities are identity 1, media 2, and realtime 3. Highest healthy priority wins; node ID breaks ties.

Because realtime holds the registry and refreshes its own highest-priority observation, it normally remains coordinator while operating. The selected coordinator has no implemented authority over wallet commits or media ownership. This feature is a status calculation, not operational leader failover.

The wallet circuit breaker opens after three consecutive failures and waits ten seconds. It then clears its counters and allows calls. It lacks a controlled single-probe half-open state, and application errors such as insufficient balance can count as failures because the wrapper treats unsuccessful wallet calls alike.

Health endpoints report a mongo boolean but return HTTP 200 even when that boolean is false. An ALB status-code health check therefore cannot infer complete database readiness from the response code alone. Database failure can disrupt all three services because they share persistence infrastructure.

### 12. Testing evidence and limits

The repository contains focused unit tests for the Lamport receive rule, vector component merging, beacon priority and expiry, integer money conversion, and preservation of a non-Cloudinary media source. These test small deterministic helpers. They do not prove cross-service transaction recovery, real NAT traversal, concurrent idempotency behavior, or production availability.

The existing project documentation describes earlier integration and browser validation. This preparation guide does not treat those statements as newly executed tests. The reviewed code and configuration establish the implementation claims above; a live demonstration establishes a separate set of runtime observations.

## Part C. Project viva questions and answers

### 1. What is the objective of Loop?

To combine live and uploaded video with realtime interaction and a demonstration wallet, while separating service responsibilities and making communication, ordering, consistency, and failure handling explicit.

### 2. Why is it a distributed system?

Its independently executing components communicate over a network and can fail separately. The proposed AWS deployment places services on different machines. Running the same services as local containers preserves process and network boundaries but does not reproduce independent physical failure domains.

### 3. What architecture does it use?

It combines a client-server web application, a service-oriented backend split into three services, shared database persistence, and hybrid P2P live media. Centralized signaling establishes direct browser media connections.

### 4. Why separate media, realtime, and wallet responsibilities?

They have different workloads and correctness requirements. Media handles lifecycle and uploads; realtime handles persistent connections and room events; wallet handles account integrity and transfers. Separation permits independent deployment, although the shared database remains a common dependency.

### 5. What is the middleware in this project?

Express handles HTTP requests, Socket.IO provides application event transport and rooms, and Mongoose supplies database access. JWT libraries support token verification. Middleware provides common mechanisms but does not remove network failures.

### 6. Which RPC is implemented?

JSON-RPC 2.0 over HTTP for wallet.transferSuperChat. It uses a method name, parameters, request ID, and result or error envelope. The project does not implement gRPC or Protocol Buffers.

### 7. Why is RPC different from calling a local function?

A remote invocation can fail before execution, during execution, or after commit but before the response arrives. A timeout leaves execution uncertain. Deadlines, idempotency keys, authentication, and explicit error handling are therefore required.

### 8. Is Socket.IO the same as WebSocket?

No. Socket.IO is a higher-level event protocol and library with rooms, acknowledgements, reconnect logic, and transport handling. WebSocket is a bidirectional transport protocol. A plain WebSocket client does not automatically speak Socket.IO.

### 9. Does video pass through realtime?

The realtime service forwards offers, answers, and ICE candidates. The audiovisual stream uses WebRTC peer connections. In the current implementation the Node realtime service is not an SFU or media relay.

### 10. What are STUN and TURN?

STUN helps discover an externally visible address. TURN relays traffic when a direct candidate pair cannot be used. The project configures STUN but no TURN service, so connectivity can fail on restrictive networks.

### 11. Can it support thousands of viewers with the current topology?

That has not been established, and broadcaster upload grows with each viewer connection. An SFU or a media encoding and CDN distribution pipeline would be required for substantially larger audiences.

### 12. Why store video outside MongoDB?

Large video objects and metadata have different access patterns. The code stores video bytes in Cloudinary and retains searchable metadata and playback identifiers in MongoDB.

### 13. What does the Lamport clock guarantee?

In a correctly instrumented execution, if event a happened before event b, L(a) is less than L(b). The converse is false. A scalar timestamp cannot determine whether two events are concurrent.

### 14. What additional information does a vector clock provide?

Component-wise comparisons can identify causal precedence or concurrency when every process follows the vector update rules. Loop contains the merge and tick mechanism, but its browser clients do not maintain full independent vectors.

### 15. What happens to these clocks after a restart?

The in-memory room clocks start again from zero. Persisted messages remain, but the service does not reconstruct the counters from them. Durable ordering would require recovered clock state, epochs, or another explicit ordering design.

### 16. How is double debit prevented?

A transfer record has a unique idempotency key, and debit, credit, ledger, and outbox changes share a transaction. An ordinary completed-request replay returns the recorded transaction. Concurrent duplicates may fail rather than return replay success, and key-payload validation needs improvement.

### 17. Why use integer paisa?

It gives an exact integer representation of monetary subunits and avoids rounding from repeated binary floating-point decimal arithmetic. The current API accepts whole rupees and multiplies by one hundred.

### 18. What is the role of the wallet lease?

It limits concurrent work on one sender wallet using an expiring database record. The transaction and conditional debit still enforce the important database invariants. The lease is not a substitute for atomic updates.

### 19. What happens if the lease holder crashes?

Other requests can acquire after expiry. However, a paused holder can later resume, which is why lease expiry alone does not provide stale-owner protection. Fencing tokens or database-enforced invariants are needed for strong safety.

### 20. Does the project implement exactly-once Super Chat delivery?

No. Wallet transfer deduplication, chat insertion, and delivery to browsers are different steps. There is no global transaction across them, and no outbox publisher currently guarantees eventual completion.

### 21. What is a transactional outbox?

It is an event record stored in the same transaction as a business update, so the event intention cannot be lost independently of that update. A separate publisher completes delivery. Loop implements the wallet recording step.

### 22. Which election algorithm is implemented?

The code selects the highest-priority healthy entry in one centralized beacon registry. It resembles the priority objective of Bully but does not exchange election, acknowledgement, and coordinator messages among independent participants.

### 23. Is a missed heartbeat proof of a crash?

No. Congestion, a partition, scheduling delay, or a long pause can also delay a heartbeat. The registry records suspicion based on a timeout.

### 24. Is the snapshot endpoint a global snapshot algorithm?

No. It reads several changing quantities sequentially. It neither records in-transit messages nor uses markers, so it is an operational observation rather than a consistent distributed cut.

### 25. What happens when wallet is unavailable?

Super Chats fail or time out, and the circuit breaker can temporarily reject further wallet calls. Ordinary chat can continue if realtime and MongoDB are healthy. A shared database outage has broader impact.

### 26. What happens when realtime fails?

Chat, room presence, and new signaling are interrupted. An already established WebRTC connection may continue temporarily because its media path is separate, although reconnect and application cleanup can subsequently recreate or close peers. There is no redundant active realtime service in the baseline.

### 27. Why is the local replica set not highly available?

Docker Compose has one MongoDB member. Replica-set mode enables transactions, but a single member supplies no second copy that can take over when it fails.

### 28. Does an Auto Scaling Group mean the application scales automatically?

Only according to its configuration and policies. These groups are fixed at one instance, so their role is capacity replacement. Realtime horizontal scaling would additionally require shared room-event distribution and appropriate connection routing.

### 29. What is the difference between Terraform and Ansible here?

Terraform declares AWS infrastructure resources and their relationships. Ansible configures the operating system and application containers on the resulting hosts. Docker defines the application package that those hosts run.

### 30. Does Loop use Kubernetes, Hadoop, blockchain, or serverless backends?

The reviewed three-service backend deployment uses EC2 and Docker. It does not implement those syllabus technologies. The frontend tooling uses a Workers-compatible runtime, which alone does not make the entire deployed application serverless.

### 31. What are the main scalability and correctness improvements?

An SFU and TURN would improve media reach and scale. A shared Socket.IO adapter and replicated realtime design would support additional realtime nodes. Durable clock handling, a dispatcher with idempotent consumers, payload-bound idempotency, unique chat transaction IDs, and proper readiness checks would strengthen correctness and recovery.

### 32. What is the central learning outcome?

Every operation needs a clearly stated boundary: where it commits, what is ordered, how duplicates are handled, and what happens when a reply is lost. The implementation demonstrates several useful mechanisms, while their limitations explain why distributed correctness requires more than connecting multiple services.

## Source map

The primary implementation references are services/identity-wallet-service/src/index.ts, money.ts, and refresh-sessions.ts; services/media-service/src/index.ts and distributed.ts; services/realtime-service/src/index.ts and distributed.ts; lib/loop-client.ts and lib/rtc.ts; app/studio/page.tsx; and components/watch-stream.tsx.

Deployment references are docker-compose.yml, Dockerfile, package.json, vite.config.ts, infra/terraform/main.tf, infra/terraform/templates/bootstrap.sh.tftpl, infra/ansible/playbook.yml, and the service environment template. README.md and the existing docs were used as orientation and checked against these sources.

All repository paths above are relative to C:/Users/mukun/Desktop/distributed-project. No credentials or deployment-state secrets were needed for this preparation.
