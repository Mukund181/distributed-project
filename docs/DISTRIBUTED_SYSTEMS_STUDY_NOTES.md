# Distributed Systems — Complete Study Notes

These notes follow the supplied syllabus unit by unit. They are written for revision, descriptive answers, vivas, and connecting theory to the Loop multimedia project. “Loop connection” boxes are examples; the application itself remains a normal streaming product rather than a teaching interface.

## Unit I — Introduction

### 1. Definition

A distributed system is a collection of autonomous computers that communicate through a network and coordinate their actions so that users perceive a coherent service. Its defining facts are concurrency, absence of a perfectly shared global clock, and the possibility that components fail independently.

A system is not distributed merely because it contains many functions. Distribution requires multiple independently executing processes or machines communicating across a boundary where delay and failure must be considered.

### 2. Goals

- **Resource sharing:** expose data, computation, devices, and services across machines.
- **Transparency:** hide unnecessary distribution details. Important forms are access, location, migration, relocation, replication, concurrency, failure, and persistence transparency.
- **Openness:** use documented interfaces and interoperable protocols rather than one closed implementation.
- **Scalability:** grow by users, geography, or administration without unacceptable loss of performance or manageability.
- **Availability and reliability:** continue useful service despite faults and reduce the chance of losing data.
- **Performance:** exploit parallelism, locality, caching, and load distribution.
- **Security:** preserve authentication, authorization, confidentiality, integrity, and availability across trust boundaries.

Transparency is not always desirable. Hiding a slow remote call behind a local-looking method can mislead developers because remote calls have latency, partial failure, retry, and duplication semantics.

### 3. Types of distributed systems

- **Distributed computing systems:** clusters, grids, clouds, and edge computing divide computation among machines.
- **Distributed information systems:** transaction-processing systems, enterprise integration, and microservices coordinate business data and operations.
- **Pervasive systems:** mobile, IoT, sensor, and ubiquitous systems contain changing membership and constrained nodes.
- **Distributed multimedia systems:** deliver time-dependent audio/video while satisfying timing and quality requirements.
- **Peer-to-peer systems:** peers can act as both clients and servers; control and resources are decentralized to varying degrees.

### 4. Architectures

**Client–server:** clients request services from known servers. It is easy to understand and secure, but a single server can become a bottleneck or failure point.

**Three-tier and n-tier:** presentation, business logic, and storage are separated. Independent tiers improve maintainability and scaling.

**Microservices:** a system is divided into independently deployable services organized around capabilities. Benefits include isolation and independent evolution; costs include network failure, observability, consistency, versioning, and operational complexity.

**Peer-to-peer:** peers communicate directly and may discover one another dynamically. Pure P2P has no central authority; hybrid P2P uses centralized discovery or signaling with direct data exchange.

**Event-driven:** producers publish events without directly invoking every consumer. It improves temporal decoupling and elasticity, but demands explicit delivery, ordering, deduplication, and schema policies.

**Data-centered:** a shared repository or distributed data store is the main coordination point. Blackboard systems, distributed databases, and file systems are examples.

**Layered and service-oriented:** responsibilities are divided into layers or reusable network services with explicit contracts.

### 5. Design issues

- **Heterogeneity:** different hardware, operating systems, languages, and network protocols.
- **Interoperability:** agreeing on interfaces, serialization, authentication, and versioning.
- **Naming and discovery:** finding a resource whose location may change.
- **Time and ordering:** clocks drift; messages may arrive late or out of order.
- **Concurrency:** simultaneous operations can race and violate invariants.
- **Consistency and replication:** replicas improve availability/read locality but must be coordinated.
- **Partial failure:** one component can fail while others continue, so failure is often uncertain rather than obvious.
- **Fault tolerance:** detection, masking, retry, redundancy, recovery, and graceful degradation.
- **Scalability:** avoid centralized bottlenecks, global locks, and broadcast-to-every-node designs.
- **Security:** authenticate principals and services, minimize privilege, encrypt traffic, validate input, and protect secrets.
- **Observability:** correlate requests across services with logs, metrics, traces, and identifiers.

### 6. Middleware

Middleware is software between applications and the operating/network layer that provides common distributed services. Examples include RPC frameworks, message brokers, object request brokers, service discovery, transaction managers, database drivers, API gateways, and authentication systems.

Middleware can provide marshalling, protocol conversion, retries, timeouts, naming, security, transactions, replication, and monitoring. It reduces repeated work but does not erase network realities. A safe API still needs explicit deadlines, idempotency, and error semantics.

### 7. Distributed multimedia systems

Multimedia differs from ordinary data because continuous media has timing constraints. Important concepts are:

- **Latency:** delay before or during playback.
- **Jitter:** variation in packet arrival time; a playback buffer trades extra latency for smoothness.
- **Bandwidth and bitrate:** available network capacity versus encoded media rate.
- **Synchronization:** maintain audio/video lip synchronization and correct frame timing.
- **QoS:** measurable quality such as delay, loss, throughput, resolution, and frame rate.
- **Adaptive bitrate streaming:** provide multiple representations and let a client select one based on bandwidth and buffer state.
- **CDN/edge delivery:** cache content near viewers, reducing origin load and latency.
- **Live architectures:** P2P has low infrastructure cost for small rooms but broadcaster upload grows with viewers; an SFU forwards selected media streams and scales interactive broadcasts better; an MCU decodes and mixes streams but consumes more server compute.

### Self-study: model of distributed computations

Model a system as processes connected by communication channels. A process has a local state; sending, receiving, and internal computation are events. A distributed execution is a partially ordered set of events rather than one universally observable sequence.

The **happened-before** relation, `→`, is the smallest transitive relation satisfying:

1. If two events occur in one process and `a` occurs before `b`, then `a → b`.
2. If `a` sends a message and `b` receives it, then `a → b`.
3. If `a → b` and `b → c`, then `a → c`.

If neither `a → b` nor `b → a`, the events are concurrent. Different system models add assumptions: synchronous systems bound processing and message delay; asynchronous systems do not; partially synchronous systems eventually provide some bounds. Algorithms must also state channel assumptions such as reliable/unreliable and FIFO/non-FIFO, plus crash, omission, or Byzantine failure models.

### Self-study: role of virtualization

Virtualization decouples a logical execution environment from physical hardware.

- **Virtual machines** virtualize hardware and run a guest OS. They provide strong isolation but have higher overhead.
- **Containers** isolate processes while sharing the host kernel. They start quickly and package applications consistently.
- **Network and storage virtualization** expose logical networks, volumes, and routers independent of physical layout.
- **Cloud virtualization** enables elastic provisioning, migration, multi-tenancy, snapshots, and infrastructure as code.

Virtualization makes placement and recovery easier, but introduces noisy-neighbor effects, abstraction leaks, image security, and another control plane that can fail.

## Unit II — Communication

### 1. Fundamentals

Distributed communication is affected by latency, finite bandwidth, loss, duplication, reordering, partitions, and endpoint failure. A protocol defines message format, valid sequences, and meaning.

**Blocking/synchronous communication** waits for completion; **non-blocking/asynchronous communication** allows other work while a result is pending. These terms describe program behavior, not necessarily whether the network is synchronous.

Important design choices are connection-oriented versus connectionless transport, request–reply versus one-way messages, persistent versus transient storage, and delivery semantics:

- **At-most-once:** zero or one execution; operations can be lost.
- **At-least-once:** retry until acknowledged; duplicates are possible.
- **Effectively-once:** at-least-once delivery plus deduplication/idempotent state changes.
- **Exactly-once:** difficult as an end-to-end claim; usually limited to a particular transaction boundary.

### 2. Remote Procedure Call (RPC)

RPC makes a client invoke a procedure implemented in another process.

Typical flow: client calls a stub → arguments are marshalled → transport sends request → server stub unmarshals → procedure executes → result or error returns. An interface definition may generate client/server code.

RPC design must specify timeouts, cancellation, authentication, versioning, and retry behavior. If a response is lost, the client cannot know whether the server did nothing, completed the operation, or is still executing it. Retrying a non-idempotent operation can duplicate effects; an idempotency key lets the server recognize the logical request.

**REST** commonly uses HTTP resources and methods. **JSON-RPC** represents procedure calls in JSON. **gRPC** uses Protocol Buffers and supports unary and streaming calls.

### 3. Message-oriented communication

Message queues and publish/subscribe systems decouple producers and consumers in time and space.

- A **queue** normally assigns each message to one consumer group member.
- **Publish/subscribe** distributes an event to interested subscribers.
- A **broker** can persist, route, retry, and acknowledge messages.
- A **dead-letter queue** stores messages that repeatedly fail processing.

Ordering is usually guaranteed only within a queue or partition, not globally. Consumers should be idempotent because redelivery can occur. The **transactional outbox** writes business state and an event record in one database transaction; a separate publisher later sends pending events. Merely storing an outbox record is not a complete outbox implementation unless a dispatcher and publication tracking exist.

### 4. Stream-oriented communication

A stream is an ordered sequence of data items over time. TCP offers a reliable ordered byte stream but not application message boundaries. Media streams prioritize timely delivery; obsolete late frames may be less valuable than newer frames.

Continuous media uses sampling, encoding, packets, timestamps, buffering, and playout. Live systems balance startup delay, jitter tolerance, bitrate, and quality. RTP commonly carries real-time media; RTCP reports quality. HTTP-based HLS/DASH segments media for scalable CDN delivery but generally add more latency than interactive WebRTC.

### 5. P2P messaging

Peer-to-peer systems distribute communication and resources among peers. Discovery may be centralized, flooding-based, tracker-based, or use a distributed hash table (DHT). Structured P2P maps keys deterministically to nodes; unstructured P2P searches more opportunistically.

Challenges include NAT traversal, peer churn, trust, free-riding, replication, lookup consistency, and security. A hybrid architecture often uses a central service for identity/discovery and direct peer links for data.

### 6. WebRTC

WebRTC enables browser-to-browser audio, video, and data. `getUserMedia()` captures camera/microphone; `getDisplayMedia()` captures a screen; `RTCPeerConnection` transports media.

Connection establishment:

1. The caller creates an SDP offer and sets it as its local description.
2. A separate signaling service sends the offer to the receiver.
3. The receiver sets the remote description, creates an answer, and sends it back.
4. Both sides exchange ICE candidates, often using trickle ICE.
5. STUN helps discover public-facing addresses; TURN relays media when a direct path cannot be established.

WebRTC deliberately does not define signaling. An application can use WebSocket, Socket.IO, HTTP, or another channel. Production systems usually need TURN because direct connections fail on some NAT/firewall combinations. [WebRTC peer-connection guide](https://webrtc.org/getting-started/peer-connections)

### Self-study: names, identifiers, and addresses

- A **name** denotes an entity and is meaningful within a naming context.
- An **identifier** uniquely and stably distinguishes an entity. A good identifier does not get reused or encode a location that may change.
- An **address** tells how or where to reach an entity and can change when it moves.

Name resolution maps a name to an identifier or address. DNS is hierarchical name resolution; service discovery maps a logical service name to healthy instances. Flat naming can use broadcasting, forwarding pointers, home-based approaches, or DHTs. Caching improves speed but creates staleness, so TTL and invalidation matter.

### Self-study: fault tolerance

A **fault** is the cause, an **error** is an incorrect internal state, and a **failure** is externally visible deviation from the specification. Faults may be transient, intermittent, or permanent.

Techniques include redundancy, replication, heartbeat/failure detectors, timeouts, retries with backoff and jitter, circuit breakers, bulkheads, checkpointing, logging, leader election, and graceful degradation. Safety means “nothing bad happens”; liveness means “something good eventually happens.” A perfect failure detector is impossible in a fully asynchronous system because a slow node and a failed node can look identical.

## Unit III — Synchronization

### 1. Clock synchronization

Physical clocks have **offset** (difference from reference time) and **drift/skew** (rate difference). External synchronization aligns clocks with UTC; internal synchronization limits differences among system clocks.

**Cristian’s algorithm:** a client requests time from a server, estimates one-way delay as half the round trip, and sets its clock accordingly. Accuracy depends on network symmetry.

**Berkeley algorithm:** a coordinator polls machines, estimates their times, removes outliers, computes an average, and instructs each node to adjust. It provides internal agreement without requiring UTC.

**NTP:** clients exchange four timestamps. With client send `t0`, server receive `t1`, server send `t2`, and client receive `t3`:

`offset θ = ((t1 − t0) + (t2 − t3)) / 2`

`round-trip delay δ = (t3 − t0) − (t2 − t1)`

NTP uses strata, multiple servers, filtering, and gradual clock adjustment. Network asymmetry limits accuracy. [RFC 5905](https://www.rfc-editor.org/rfc/rfc5905)

### 2. Logical clocks and Lamport’s algorithm

Logical clocks order events without claiming wall-clock time. A Lamport clock `C` follows:

1. Before each local event, increment `C`.
2. Send `C` with every message.
3. On receiving timestamp `T`, set `C = max(C, T) + 1`.

The clock condition is: if `a → b`, then `C(a) < C(b)`. The converse is false; a smaller timestamp does not prove causality. A total order can be formed using `(timestamp, process-id)` as a tie-breaker. [Lamport’s original paper](https://www.microsoft.com/en-us/research/publication/time-clocks-ordering-events-distributed-system/)

### 3. Vector clocks

Each of `N` processes maintains a vector of `N` counters. Process `i` increments component `i` for a local/send event. A sent message carries the vector. On receive, take the component-wise maximum with the received vector, then increment the receiver’s component.

`V(a) < V(b)` when every component of `V(a)` is at most the corresponding component of `V(b)` and at least one is smaller. For valid vector clocks, `a → b` iff `V(a) < V(b)`. If vectors are incomparable, the events are concurrent. The cost is metadata proportional to the number of participants; dynamic systems need compact or version-vector variants.

### 4. Global state

A global state contains every process’s local state plus the state of communication channels. A cut is **consistent** if it never includes a receive without its corresponding send.

The Chandy–Lamport snapshot assumes reliable FIFO channels:

1. Initiator records its state and sends a marker on each outgoing channel before later application messages.
2. On its first marker, a process records its state, records that incoming channel as empty, sends markers, and begins recording messages arriving on other incoming channels.
3. A later marker ends recording for that channel; recorded messages are its channel state.

It captures a meaningful consistent state without stopping the application or sharing a clock. Uses include deadlock, termination, token-loss, and checkpoint analysis. [Original Chandy–Lamport paper](https://www.microsoft.com/en-us/research/wp-content/uploads/2016/12/Determining-Global-States-of-a-Distributed-System.pdf)

### 5. Election algorithms

Election selects one coordinator among eligible processes.

**Bully algorithm:** when a process suspects the coordinator failed, it sends election messages to all higher-ID processes. If none replies, it becomes coordinator. If a higher process replies, that process continues the election. The highest live ID eventually wins under the assumptions of reliable communication, known membership, and accurate eventual failure detection. Worst-case message cost is `O(n²)`.

**Ring algorithm:** processes form a logical ring. An election message circulates containing candidates; the highest ID is chosen and a coordinator message circulates. Basic variants use `O(n)` to `O(n²)` messages depending on representation and initiators.

Election is not consensus. Election chooses a leader; consensus makes processes agree on a value despite failures and generally requires stronger protocols.

### 6. Distributed mutual exclusion

Requirements are mutual exclusion, progress/deadlock freedom, starvation freedom/fairness, and preferably bounded waiting.

**Centralized:** request permission from one coordinator. About three messages per entry (request, grant, release), but the coordinator is a bottleneck/failure point.

**Lamport mutex:** broadcast timestamped `REQUEST`, collect `REPLY` from every process, and enter when the request is at the head of the local timestamp-ordered queue and all replies arrived. Broadcast `RELEASE` on exit. Cost: `3(N−1)` messages per critical-section entry.

**Ricart–Agrawala:** broadcast `REQUEST`; receivers reply immediately unless they are requesting with higher priority or inside the critical section. Deferred replies are sent on exit. Cost: `2(N−1)` messages.

**Token ring:** only the token holder enters. It is efficient under load and naturally fair, but token loss and member failure require detection and regeneration without creating duplicate tokens.

**Quorum based:** obtain permission from a subset whose quorums intersect. It reduces messages but needs careful handling of deadlock, failures, and quorum construction.

### 7. Beacon protocol

A beacon/heartbeat is a periodic liveness message containing node identity, role, sequence/time, and optionally load or priority. A monitor suspects a node after a timeout. Beacons support membership, health monitoring, coordinator observation, and stale-session cleanup.

Timeouts produce an imperfect failure detector: a delayed message can cause false suspicion, while a long timeout slows detection. Adaptive timeouts, consecutive-miss thresholds, and monotonic local timers reduce mistakes. A priority-based beacon registry can identify the highest-priority recently observed node, but it is not automatically a complete Bully, Raft, or consensus protocol.

### Self-study: Lodha–Kshemkalyani fair mutual exclusion

The Lodha–Kshemkalyani (LK) algorithm is a permission-based, timestamp-ordered, fair distributed mutual exclusion algorithm for asynchronous reliable message-passing systems. It uses `REQUEST`, `REPLY`, and `FLUSH` messages, local request queues, and information about replies. Concurrent requests can act as implicit logical replies, which reduces communication compared with always exchanging explicit replies. After leaving the critical section, `FLUSH` helps transfer permission/priority to waiting requests.

It preserves timestamp fairness and uses between `N−1` and `2(N−1)` messages for a critical-section entry, depending on concurrency. Key exam point: it improves fair permission-based mutual exclusion; it is not a token-ring algorithm and it still depends on the assumed reliable processes/channels. [Original paper](https://www.cs.uic.edu/~ajayk/int/mex.pdf)

### Self-study: Knapp’s classification of distributed deadlock detection

A wait-for graph represents a blocked process by directed dependency edges. Under the **AND model**, a process waits for all requested resources; a directed cycle represents deadlock. Under the **OR model**, it waits for any one of several alternatives; deadlock corresponds to a knot rather than merely a cycle.

Knapp groups distributed deadlock detection algorithms into:

- **Path-pushing:** sites send portions of the wait-for graph so another site can construct paths/cycles.
- **Edge-chasing:** small probes follow dependency edges; a probe returning appropriately to its initiator indicates deadlock.
- **Diffusion computation:** a blocked initiator propagates queries through dependencies and gathers replies to determine whether the dependent computation can proceed.
- **Global-state detection:** obtain a consistent distributed snapshot and evaluate the global wait-for condition.

Comparison dimensions include message cost, stored information, phantom-deadlock risk, model supported (AND/OR), and ability to handle dynamic dependencies. [Knapp’s paper](https://ics.uci.edu/~cs223/papers/p303-knapp.pdf)

## Unit IV — Emerging Distributed Paradigms

### 1. Distributed object-based systems

Objects expose state and methods across process boundaries. Remote references, proxies/stubs, object activation, and brokers make invocation possible. CORBA, Java RMI, and distributed component systems are examples.

The major trap is pretending a remote object is local. Remote invocation has latency, partial failure, serialization constraints, concurrency, and versioning. Coarse-grained interfaces and explicit failure contracts are safer than chatty fine-grained methods.

### 2. Distributed web-based systems

Web systems use URIs, HTTP, proxies, caches, browsers, APIs, and web services. REST emphasizes resources, uniform methods, stateless requests, cacheability, and layered components. Modern applications add API gateways, CDNs, microservices, WebSockets, authentication tokens, and observability.

Stateless application instances scale easily, while state moves to databases, caches, object stores, or brokers. Cookies/JWTs carry identity context but require expiry, rotation, revocation strategy, and CSRF/XSS protection.

### 3. Distributed file systems

A DFS provides file access across machines with naming, location transparency, sharing, replication, caching, consistency, and fault recovery. Design questions include stateful versus stateless servers, cache validation, locking, file/session semantics, and metadata scalability.

NFS emphasizes remote file access. AFS uses aggressive whole-file caching. HDFS is designed for very large files, commodity hardware, high-throughput streaming access, large blocks, and replication. Its NameNode manages namespace/metadata while DataNodes store blocks; it favors write-once/read-many workloads over low-latency random updates. [HDFS architecture guide](https://hadoop.apache.org/docs/stable/hadoop-project-dist/hadoop-hdfs/HdfsDesign.html)

### 4. Serverless architectures

In serverless computing, the provider provisions, scales, patches, and operates underlying servers while developers deploy functions or managed services. Functions are commonly event-triggered and horizontally scaled.

Benefits: reduced operations, fine-grained scaling, and pay-per-use. Costs: cold starts, execution limits, provider coupling, distributed tracing difficulty, unpredictable tail latency, and external state management. Functions should not assume local memory persists. AWS Lambda runs handlers in response to events/API calls and manages execution environments and scaling. [AWS Lambda overview](https://docs.aws.amazon.com/lambda/latest/dg/welcome.html)

### 5. Case studies

**Megaport:** its software-defined network provides on-demand private connectivity. A Virtual Cross Connect is a logical connection, while Megaport Cloud Router is a managed Layer-3 virtual router joining multiple VXCs and enabling multi-region or multicloud routing without customer-owned routing hardware. This demonstrates network virtualization and control/data-plane separation. [MCR overview](https://docs.megaport.com/mcr/)

**Cloudflare:** operates a global reverse-proxy edge network. Proxied DNS returns shared Anycast addresses so routing sends users toward a nearby point of presence. At the edge Cloudflare can terminate connections, cache content, filter attacks, and contact the origin. This demonstrates geographic distribution, Anycast, caching, replication, load distribution, and hiding/protecting origins. [Cloudflare architecture](https://developers.cloudflare.com/fundamentals/concepts/how-cloudflare-works/)

**AWS:** exposes virtualized compute, storage, databases, networking, load balancing, serverless execution, monitoring, and infrastructure APIs across regions and availability zones. EC2 provides VMs; Auto Scaling manages desired capacity; ALB routes application traffic; S3 provides object storage; CloudFront is a CDN; IAM controls authorization. The shared-responsibility model means AWS secures the cloud infrastructure while customers still configure identities, networks, data, and applications.

**Apache Hadoop:** HDFS distributes replicated blocks; MapReduce moves parallel computation toward data; YARN manages cluster resources and job scheduling. The design emphasizes throughput, data locality, failure recovery, and scale-out commodity nodes rather than interactive latency.

**Kubernetes:** a declarative orchestration system. The control plane contains the API server, etcd, scheduler, and controller manager. Worker nodes run kubelet, a container runtime, and usually a network proxy/plugin. Pods are the scheduling unit; Deployments reconcile replica count; Services provide stable discovery/load balancing; StatefulSets give stable identities to stateful workloads. Controllers continuously compare desired and observed state. [Kubernetes components](https://kubernetes.io/docs/concepts/overview/components/)

### Self-study: blockchain and distributed ledgers

A distributed ledger is replicated among participants who agree on valid state transitions. A blockchain groups transactions into hash-linked blocks, making historical modification evident. Components include digital signatures, hashes/Merkle trees, peer dissemination, a consensus mechanism, and replicated validation.

Permissionless systems allow open participation and need Sybil resistance such as proof of work or stake. Permissioned ledgers restrict validators and can use Byzantine fault-tolerant protocols. Benefits include shared auditability without one database owner; trade-offs include low throughput, confirmation delay, storage growth, privacy, governance, key loss, and smart-contract bugs. Blockchain is appropriate only when mutually distrustful parties genuinely need a shared append-only history; an ordinary replicated database is usually simpler and faster within one organization. [Bitcoin paper](https://bitcoin.org/bitcoin.pdf)

### Self-study: trade-offs in modern distributed databases

**CAP:** during a network partition, a system cannot guarantee both linearizable consistency and availability for every request. “CA/CP/AP” is an oversimplification because partitions are the condition under which the real choice appears. [Gilbert–Lynch formalization](https://groups.csail.mit.edu/tds/papers/Gilbert/Brewer2.pdf)

**Consistency models:** linearizability matches a single real-time copy; sequential consistency preserves a common operation order but not real time; causal consistency preserves causal order; eventual consistency promises convergence when updates stop.

**PACELC:** if there is a Partition, choose Availability or Consistency; Else, systems still trade Latency against Consistency.

Other choices include synchronous versus asynchronous replication, leader-based versus leaderless writes, quorum sizes, conflict resolution, sharding key, secondary indexes, transactions, geo-replication, and durability. Stronger guarantees simplify application reasoning but can add coordination latency and reduce availability. Weaker guarantees improve locality/availability but push anomalies and conflict handling into the application.

## Rapid revision comparisons

| Topic | Core idea | Strength | Limitation |
|---|---|---|---|
| Lamport clock | scalar logical counter | low metadata, total-order extension | cannot identify concurrency |
| Vector clock | counter per participant | captures causal order/concurrency | metadata grows with participants |
| RPC | direct request/reply | familiar API and immediate result | temporal coupling and ambiguous failure |
| Message broker | durable asynchronous messages | decoupling and buffering | duplicates, ordering, broker operation |
| P2P media | direct peer transport | low server media cost for small rooms | NAT/TURN and sender bandwidth |
| Replication | multiple data copies | availability and read locality | consistency and failover complexity |
| Heartbeat | periodic liveness evidence | simple failure suspicion | false suspicion under delay |
| Chandy–Lamport | marker-based snapshot | consistent global state without stopping | requires stated channel assumptions |
| Serverless | managed event-driven compute | elasticity and low operations | limits, cold starts, externalized state |

## Suggested answer structure

For an 8–10 mark answer: define the problem; state assumptions; explain the algorithm in numbered steps; show one small example; give message/time/storage cost; list safety/liveness properties; finish with limitations and one application. For comparisons, use common dimensions instead of unrelated feature lists.

## Primary references

- Leslie Lamport, [Time, Clocks, and the Ordering of Events](https://www.microsoft.com/en-us/research/publication/time-clocks-ordering-events-distributed-system/)
- Chandy and Lamport, [Determining Global States of a Distributed System](https://www.microsoft.com/en-us/research/wp-content/uploads/2016/12/Determining-Global-States-of-a-Distributed-System.pdf)
- [RFC 5905: Network Time Protocol](https://www.rfc-editor.org/rfc/rfc5905)
- [WebRTC peer connections](https://webrtc.org/getting-started/peer-connections)
- [MongoDB replication](https://www.mongodb.com/docs/manual/replication/)
- [Socket.IO delivery guarantees](https://socket.io/docs/v4/delivery-guarantees/)
- [Kubernetes components](https://kubernetes.io/docs/concepts/overview/components/)
- [HDFS architecture](https://hadoop.apache.org/docs/stable/hadoop-project-dist/hadoop-hdfs/HdfsDesign.html)

