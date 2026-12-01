# Distributed Systems: Formal Study Notes

Units I-IV, all specified self-study topics, and the conceptual foundations of the five laboratory assignments

Final Year B.Tech, Computer Engineering | Curriculum Regulations 2023, effective 2026-27

These notes follow the syllabus supplied with the request. They develop definitions, mechanisms, assumptions, worked examples, and limitations in textbook form. The supplied Units I, III, and IV PDFs establish the course coverage; additional explanations fill their omissions. The lab section explains the algorithms and execution behavior rather than claiming that those lab programs exist in the Loop project. Product-specific references were checked on 29 October 2026.

## Unit I. Introduction to Distributed Systems

### 1. Definition and defining characteristics

A **distributed system** consists of autonomous computing components that communicate through a network and coordinate to provide a service. A classical definition emphasizes that independent computers appear to users as one coherent system. Coherence refers to an intelligible service abstraction; it does not mean that every replica is identical at every instant or that all distribution must be hidden.

Three fundamental characteristics distinguish distributed execution. **Concurrency** means several processes can execute and access resources at the same time. **Absence of a perfectly shared global clock** means timestamps from different machines cannot be compared without considering synchronization and uncertainty. **Independent or partial failure** means one process or link can fail while other components continue operating.

Each machine has local processing and memory. Communication crosses a boundary at which delay, loss, duplication, disconnection, and process failure matter. A distributed shared-memory abstraction may be constructed above message passing, but it does not remove the underlying network.

For example, a registration request may reach an identity service, create a database record, and lose its reply before the browser receives it. The browser has not observed success, even though the server completed the operation. This uncertainty is a property of distributed communication, not merely a programming exception.

### 2. Overview: how distributed services operate

A typical request passes through naming and discovery, routing, execution, data access, and response delivery. Naming resolves a service identity to a usable endpoint. Routing selects a service or replica. Execution may invoke other services or publish events. Data access may involve a primary replica, partition, cache, or quorum. The result returns through the network, where it can still be delayed or lost.

The **control plane** manages decisions such as membership, routing configuration, and placement. The **data plane** carries application requests and data. A media platform may use a central signaling control path while sending live video over a separate peer media path.

Distribution should be distinguished from parallelism. Parallel computing executes work simultaneously; it can occur within one shared-memory machine. Distributed computing emphasizes separate execution domains and communication. A cluster can be both parallel and distributed. Also, a distributed application need not be decentralized: one coordinator may control many networked workers.

### 3. Goals

**Resource sharing** allows remote access to computation, storage, datasets, devices, and services. It improves utilization but introduces access control, contention, and ownership issues.

**Openness** means interfaces and protocols are specified so that independently developed components can interoperate. HTTP and standard serialization formats support openness, but interface semantics and version compatibility must also be documented.

**Scalability** means useful service can be maintained as demand or organizational reach increases. Size scalability concerns users and resources; geographical scalability concerns distance and network delay; administrative scalability concerns coordination across organizations. Horizontal scaling adds nodes, while vertical scaling increases one node's capacity. Elasticity is the ability to adjust allocated capacity as demand changes.

**Performance** includes response latency, throughput, and resource efficiency. Adding servers does not automatically reduce latency: communication, coordination, and serial work can dominate. If fraction s of a workload is inherently serial, an idealized speedup with n workers is bounded by 1 / (s + (1-s)/n), before network overhead is included.

**Reliability** concerns correct operation over an interval. **Availability** concerns readiness to provide service when requested. In a simple repairable-system model, availability is approximately MTBF / (MTBF + MTTR), where MTBF is mean time between failures and MTTR is mean time to repair. Fast recovery can improve availability without reducing the frequency of failures.

**Fault tolerance** is continued correct or acceptably degraded operation despite specified faults. **Security** protects identity, authority, confidentiality, integrity, and service availability across trust boundaries. These goals interact: synchronously coordinating replicas can improve consistency while increasing latency and reducing availability during partitions.

### 4. Distribution transparency

Transparency hides selected implementation details behind a stable abstraction.

- **Access transparency:** clients use a common interface despite differences in representation or access mechanism. A file API may support both local and remote files.
- **Location transparency:** a resource can be named without embedding its physical machine location. A service name can remain stable while its IP address changes.
- **Migration transparency:** moving a resource does not require changes to how clients refer to it.
- **Relocation transparency:** movement can occur while the resource is in use without exposing that movement to the client.
- **Replication transparency:** several physical copies implement one logical resource.
- **Concurrency transparency:** concurrent activity is coordinated so clients observe behavior consistent with the documented contract.
- **Failure transparency:** selected failures and recovery actions are masked, within the limits of the fault model.
- **Persistence transparency:** the interface hides whether an object is currently in memory or restored from durable storage.

Transparency is a design choice rather than an unlimited objective. A local-looking remote method still has network latency and uncertain execution after timeout. Hiding these properties completely encourages unsafe retries and unrealistic performance assumptions.

### 5. Types of distributed systems

**Distributed computing systems** divide computation across machines. A cluster normally has close administrative control and relatively fast interconnects. A grid combines resources across independent domains, often with heterogeneous policies and hardware. Cloud computing exposes pooled resources through managed interfaces and elastic provisioning. Edge computing places processing nearer devices or users to reduce communication distance and central traffic.

**Distributed information systems** coordinate data and business operations. Examples include transaction-processing platforms, service-oriented enterprise applications, and distributed databases. Their central concerns include concurrency, transaction boundaries, integration, and consistency.

**Distributed pervasive systems** include mobile, sensor, embedded, and IoT environments. Devices may move, disconnect, or operate with limited energy and memory. Membership and context can change frequently. IoT is a major example, not a synonym for every pervasive system.

**Distributed multimedia systems** transport and process time-dependent media. Timing and quality requirements make late delivery different from ordinary data loss. **Peer-to-peer systems** distribute service roles among peers; their classification concerns architecture and control, so it can overlap with the preceding purpose-based categories.

### 6. Architectural styles and deployment architectures

An architectural style describes logical organization and interaction. A deployment architecture specifies where components execute. A layered design may therefore be deployed using client-server machines, and a web application may combine several styles.

**Layered architecture** separates responsibilities into levels with defined interfaces. Lower layers provide services to higher layers. Strict layering restricts dependency direction; relaxed layering permits selected bypasses. Layering improves modularity but can add copying, translation, and call overhead.

**Object-based architecture** organizes functionality into stateful objects exposing methods. A remote object reference identifies an object whose method executes elsewhere. Proxies and communication middleware bridge the boundary.

**Data-centered architecture** coordinates components through a repository such as a database or distributed file system. It simplifies shared access but makes data availability and schema evolution central concerns. A shared dataspace can also decouple producers and consumers in time.

**Event-based architecture** lets producers publish facts or notifications and consumers subscribe or process them later. It reduces direct dependencies between producers and consumers, but ordering, duplicates, event versioning, and delayed observation must be specified.

**Client-server architecture** assigns request initiation to clients and service provision to servers. A single server is simple but can become a bottleneck or failure point; replication and load balancing can distribute the server role.

**Three-tier architecture** separates presentation, application logic, and data management. N-tier designs introduce further functional tiers. A logical tier is not necessarily a separate physical machine.

**Peer-to-peer architecture** allows peers to provide and consume resources. Centralized discovery with direct peer transfer is hybrid P2P. A fully decentralized overlay distributes both lookup and service provision. Decentralization makes discovery, churn, trust, and coordinated updates harder.

**Service-oriented and microservice architectures** expose capabilities through contracts. Microservices emphasize independently deployable boundaries around business responsibilities. Benefits include independent evolution and scaling; costs include network communication, versioning, distributed debugging, and cross-service consistency. Splitting functions into separate processes is insufficient if every change still requires coordinated deployment.

### 7. Principal design issues

**Heterogeneity and interoperability:** machines, operating systems, languages, byte orders, and data formats differ. Protocols and serialization must define meaning as well as syntax. A field called amount is ambiguous without a currency and unit.

**Naming and discovery:** resources outlive individual addresses. A logical service identity must resolve to a currently reachable endpoint, and cached resolutions may become stale.

**Concurrency and coordination:** two requests may both read balance 100 and independently attempt withdrawals of 80. A conditional atomic update or suitable transaction is needed; checking in application memory and writing later is unsafe.

**Replication and consistency:** copies improve locality and resilience, but updates must propagate. Strong coordination increases communication cost; asynchronous replication allows temporary differences. A consistency model specifies acceptable observations.

**Failure and recovery:** timeouts detect lack of response, not definite failure. Recovery must account for operations already completed before a crash or lost reply. Retry budgets, idempotency, checkpointing, and reconciliation address different parts of this problem.

**Scalability:** central directories, global locks, and all-to-all broadcasts can limit growth. Partitioning distributes different data; replication duplicates the same data; caching stores reusable results. These techniques solve different problems and have different consistency costs.

**Security and observability:** authenticate users and services, authorize each operation, protect secrets, and correlate events across components. Logs, metrics, and traces help reconstruct an execution, but wall-clock log order alone does not establish causality.

### 8. Middleware

Middleware is software between application logic and lower-level operating-system or network facilities that provides reusable distributed services. It can implement serialization, remote invocation, messaging, naming, security, transactions, or replication support.

An RPC framework generates stubs and dispatches calls. Message-oriented middleware buffers and routes messages. An object request broker locates remote objects and invokes methods. Database drivers handle server selection and database protocols. A gateway can centralize ingress authentication or routing.

Middleware improves interoperability and reduces repeated infrastructure code, but its guarantees must be understood. A broker acknowledgement may mean durable storage rather than completed consumer processing. An RPC retry may repeat a business action. A connection pool improves resource reuse but does not guarantee database availability.

### 9. Distributed multimedia systems

A distributed multimedia system captures, encodes, stores, transports, and presents media across networked components. Audio and video are continuous media because correct presentation depends on time as well as content.

**Latency** is delay from production to presentation. **Jitter** is variation in delivery delay. **Bitrate** is encoded data per unit time; **bandwidth** is network carrying capacity. **Packet loss** removes information, while late packets may be useless even if eventually delivered. Quality of service is expressed through measurable delay, loss, throughput, and timing bounds; quality of experience describes the resulting user experience.

A playback or jitter buffer delays presentation to absorb variation. Increasing it can reduce underruns while increasing latency. For a 4 Mbit/s representation and a five-second buffer, approximately 20 Mbit, or 2.5 MB, of encoded data is buffered before overhead.

**Intramedia synchronization** preserves timing within one medium, such as video frame intervals. **Intermedia synchronization** coordinates different media, such as matching speech to lip movement. Timestamps and a presentation clock are needed because arrival order and arrival time can vary.

Compression reduces network use but introduces processing delay and possible quality loss. Adaptive bitrate delivery offers several encoded representations; the player selects among them using bandwidth and buffer observations. Merely storing several resolution URLs does not implement an adaptation algorithm.

For recorded media, segment caching and a CDN reduce repeated origin traffic. Interactive live media commonly prioritizes low latency using WebRTC. An SFU forwards streams without generally mixing all content into one composite. An MCU decodes and combines streams, usually requiring more server processing. Direct peer fan-out avoids a central media server but places replication traffic on the sender.

### 10. Self-study: a model of distributed computations

Model a system as processes P1 through Pn connected by directed communication channels. Each process has a local state consisting of variables, control location, and relevant local resources. Events are internal computations, sends, or receives. A local history is the ordered sequence of events at one process.

The **happened-before relation**, written a -> b, is defined by three rules: events in one process follow local execution order; sending a message precedes receiving that message; and the relation is transitive. Events are concurrent when neither precedes the other. Concurrent does not mean that physical timestamps must be equal.

Suppose P1 writes a value and sends it to P2, which then computes a result. The write causally precedes the computation. An independent event at P3 is not ordered against either event unless a communication chain establishes such a relation. A distributed execution is consequently a partial order, even though an observer may choose a total ordering that extends it.

A **synchronous model** supplies known bounds on process execution and message delay. An **asynchronous model** supplies no such finite known timing bounds; it does not mean messages never arrive. **Partial synchrony** captures systems where timing bounds hold eventually or exist without initially being known.

Channel assumptions include reliability, FIFO ordering, duplication, and finite delay. Failure assumptions distinguish crash-stop, crash-recovery, omission, and Byzantine behavior. Correctness statements are conditional on these assumptions.

A **safety property** states that an unacceptable event never occurs, such as two processes entering an exclusive critical section simultaneously. A **liveness property** states that required progress eventually occurs. A system that blocks every request can preserve safety while violating liveness. Global state and consistent cuts are developed in Unit III.

### 11. Self-study: virtualization in distributed systems

Virtualization separates a logical resource from its physical implementation. A virtual machine presents virtual hardware to a guest operating system, usually through a hypervisor. Containers isolate processes while sharing the host kernel. Containers normally start faster and use fewer resources, while VMs provide a separate guest kernel and a different isolation boundary.

Virtual networks provide logical addressing, segmentation, and routing over physical infrastructure. Virtual storage exposes volumes or logical objects independently of particular disks. These abstractions support reproducible deployment, consolidation, resource allocation, and migration.

Virtualization helps place and replace application components, but it does not itself replicate application data or resolve concurrent updates. Three containers on one laptop still share the laptop's failure domain. Three VMs on one physical host likewise remain exposed to that host's failure. Placement across independent hosts or zones is a separate resilience decision.

Live migration can pause execution and alter latency, which matters for timeouts and leases. Shared hardware can also cause contention between tenants. Distributed algorithms must tolerate the timing behavior of their actual virtualized environment.

## Unit II. Communication

### 1. Communication fundamentals

Communication exchanges information between processes through an agreed protocol. A protocol defines message structure, valid exchanges, interpretation, and error behavior. An endpoint combines a reachable network location with a process-facing communication interface, commonly an address and port.

At the application boundary, **serialization or marshalling** converts values into a transferable representation. **Deserialization or unmarshalling** reconstructs them. A schema must specify types, field meanings, units, optional values, and compatibility rules. Language-specific pointers cannot simply be transmitted and dereferenced on another machine.

The transport layer supplies different abstractions. **TCP** is a reliable ordered byte stream between endpoints while a connection operates; it does not preserve application message boundaries. **UDP** sends datagrams without built-in reliable delivery or ordering. Applications may build recovery above UDP. Neither a TCP write nor a network acknowledgement proves that a business transaction committed.

A TCP receiver can obtain one application message in several reads or several messages in one read. A protocol therefore needs framing, such as a length prefix, delimiter with escaping, or structured record format. A four-byte length followed by that many payload bytes is a common design.

Unicast targets one receiver. Multicast targets a group, while broadcast targets every member of a defined network scope. Application-level publish/subscribe can implement group dissemination without requiring IP multicast.

### 2. Communication classifications

**Blocking and nonblocking** describe the behavior of an operation at the calling process. A blocking receive waits until its completion condition holds. A nonblocking operation returns control earlier and reports completion through polling, callbacks, or another mechanism.

**Synchronous and asynchronous communication** describe coordination between sender and receiver, but exact terminology varies by interface. In a rendezvous-style synchronous send, the sender waits for the receiver to participate. In asynchronous messaging, the sender can proceed after handing the message to a local or intermediate service. An asynchronous API can still implement a request that logically waits for a remote result.

**Transient communication** requires the relevant endpoints or transport facilities to be active during exchange; undelivered messages may be discarded. **Persistent communication** stores a message until it can be delivered or expires under policy. Persistence is independent of whether the programming API is blocking.

These terms must not be confused with the synchronous and asynchronous **system models** of Unit I, which concern timing bounds used in algorithm proofs.

### 3. Remote Procedure Call: concept and execution

RPC allows a process to request execution of a procedure in another process through a call-oriented interface. The client stub looks like a callable routine but packages the invocation as a message. The server stub or dispatcher reconstructs the arguments, invokes the implementation, and encodes the result.

A conventional execution contains the following steps:

1. The client calls a stub with arguments and an operation identity.
2. The stub marshals the arguments and attaches request metadata.
3. The runtime locates or connects to the remote endpoint and sends the request.
4. The server validates and unmarshals the message, then dispatches the operation.
5. The operation executes and produces a result or application error.
6. The result is marshalled into a reply and returned to the client.
7. The client correlates the reply with its request and completes the local call.

An interface definition specifies methods, input and output types, and errors. Generated stubs improve compatibility, but semantic changes such as changing an amount from rupees to paisa still require coordinated versioning.

Ordinary values are normally transmitted by value. A remote object reference can represent a target object, but it is not a raw memory address. RPC frameworks differ in how they support objects, streams, cancellation, and metadata.

### 4. RPC failure semantics and example

Failure can occur before the server receives a request, after receipt but before execution, during execution, or after completion but before the reply reaches the client. The final case creates **uncertain outcome**: the client cannot infer non-execution from a timeout.

**At-most-once execution** avoids duplicate execution through request identification and duplicate suppression, but can leave the client without a successful result. **At-least-once execution** retries until acknowledgement under suitable recovery assumptions; duplicate execution is possible. **Exactly-once effect** requires deduplication to be durably tied to the business update. It is a scoped application guarantee, not a property obtained merely by using TCP.

Suppose transfer(requestId=K, amount=50) commits and its reply is lost. Retrying with a new ID can charge again. Retrying with K lets the server find the existing result if the ID and update were recorded atomically. The server must also reject reuse of K with a different request body, otherwise the identifier no longer denotes one operation.

An operation is **idempotent** when applying it repeatedly has the same effect as applying it once. Setting a document status to closed can be idempotent; incrementing a balance is not inherently idempotent. A non-idempotent operation can be made retry-safe using a durable operation key.

A deadline bounds how long the caller waits. Cancellation communicates that the result is no longer wanted, but it does not automatically roll back work that already committed. Bounded retries, exponential backoff, and jitter reduce synchronized retry storms.

### 5. RPC, REST, JSON-RPC, and gRPC

RPC emphasizes named operations, such as transferSuperChat(parameters). REST is an architectural style organized around resources, representations, and a uniform interface. A REST endpoint may internally invoke RPC, so the two can coexist at different boundaries.

JSON-RPC defines a JSON request/response envelope with a method, parameters, and identifier. gRPC defines services and messages, commonly using Protocol Buffers and HTTP/2; it supports unary calls and streaming forms. A socket API is lower level and leaves framing and operation semantics largely to the application. Source for gRPC concepts: [gRPC introduction](https://grpc.io/docs/what-is-grpc/introduction/).

Selection depends on client compatibility, schema needs, streaming requirements, observability, and operational constraints. Compact encoding can improve bandwidth use, but cannot eliminate network latency or ambiguous outcomes.

### 6. Message-oriented communication

Message-oriented communication exchanges discrete messages instead of exposing every interaction as a synchronous call. A producer sends to a queue, topic, or endpoint; a consumer processes messages independently. A broker can route, buffer, persist, and deliver them.

In a **work queue**, competing consumers divide the workload, with one successful processing outcome intended for each task. In **publish/subscribe**, several subscribers can independently receive the same publication. Topics organize dissemination by subject. Producers and consumers need not know one another's network addresses when the broker supplies indirection.

Consider a video-upload service publishing VideoReady. A notification consumer and an analytics consumer may both need the event. A single competing-consumer queue would divide events between them, whereas separate subscriptions allow both capabilities to observe every relevant event.

Durability means accepted messages survive specified failures. Acknowledgement indicates a defined stage of progress. A consumer that acknowledges before storing its result can lose work if it crashes. A consumer that stores a result and crashes before acknowledgement can process the same message again. Idempotent handlers or transactional consumption address this boundary.

**Ordering** is normally scoped to a queue, partition, producer, or key. Multiple partitions improve parallelism but do not automatically give one global order. **Backpressure** limits upstream production when consumers cannot keep up. Without it, queues and memory can grow until latency or storage becomes unacceptable.

A dead-letter queue isolates messages that repeatedly fail processing. It does not fix their underlying schema or business error. Operational recovery needs inspection, correction, and controlled reprocessing.

### 7. Reliable event workflows

The **transactional outbox** solves the local dual-write problem. A service writes business state and an outgoing event record in one transaction. A dispatcher later publishes the event. If publication succeeds but marking the outbox fails, the event can be published again; consumers therefore need deduplication.

A consumer **inbox** can store processed event IDs in the same transaction as its local update. This can make a consumer's database effect idempotent. It does not automatically cover an unrelated external action, such as an email provider or bank API, unless that action has its own compatible idempotency protocol.

An event such as PaymentCommitted describes a completed fact. A command such as SendNotification requests an action. Distinguishing them helps define ownership, retry semantics, and rejection behavior.

### 8. Stream-oriented communication

A stream is a sequence of related data items whose order and, for continuous media, timing are significant. Audio samples and video frames have presentation requirements. A data stream used for analytics can also be ordered and continuous without requiring media playback deadlines.

**Asynchronous transmission** places no strict bound on delivery timing. **Synchronous transmission**, in a common multimedia classification, has a maximum delivery delay. **Isochronous transmission** constrains timing variation using both lower and upper delay bounds or an equivalent bounded presentation interval. These are timing properties, not guarantees automatically supplied by a TCP connection.

A multimedia stream may specify bitrate, frame rate, encoding, maximum tolerable delay, jitter, and loss. Packet sequence numbers help detect loss and reordering; timestamps support presentation scheduling. A buffer absorbs jitter, and congestion control adapts sending rate to available capacity.

Reliable retransmission is valuable only while recovered data remains useful. Retransmitting an old frame after its playback deadline may increase congestion without improving the live presentation. Systems may combine retransmission, forward error correction, selective dropping, and bitrate adaptation.

RTP supplies media-oriented sequence and timestamp information, while RTCP supplies associated control and feedback functions. HTTP segmented streaming is commonly suited to scalable buffered playback. The appropriate choice depends on interactivity and acceptable latency.

### 9. P2P messaging

In a P2P system, nodes can both request and supply resources. The physical network provides connectivity; an **overlay network** defines application-level neighbor relationships and routing.

An **unstructured overlay** does not impose a deterministic mapping from keys to peers. Search may use flooding, limited-hop queries, or random walks. It handles varied queries but can produce substantial traffic. A **structured overlay**, such as a distributed hash table, maps keys to responsible peers and uses routing rules for efficient lookup.

In a Chord-style ring, identifiers occupy a circular space and a key is assigned to the first appropriate successor node. Routing shortcuts reduce expected lookup hops under the protocol's assumptions. Membership changes require updates to routing and responsibility. The data must be replicated if its only owner may leave.

**Churn** is the continual arrival and departure of peers. Bootstrapping discovers an initial contact; membership maintenance tracks neighbors; routing finds a destination; replication preserves data despite departures. NAT traversal and untrusted peers introduce separate connectivity and security problems.

Hybrid systems use centralized discovery, identity, or signaling while transferring data directly. P2P does not imply that there is no server anywhere. Nor does a P2P overlay automatically guarantee trust, fairness, or censorship resistance.

### 10. WebRTC

WebRTC supports realtime communication through browser-facing APIs and interoperable protocols. RTCPeerConnection manages connectivity and media negotiation. MediaStream tracks represent captured audio/video. RTCDataChannel carries application data and can use ordered or partially reliable delivery configurations. Source: [W3C WebRTC specification](https://www.w3.org/TR/webrtc/).

The application supplies **signaling**, usually over HTTP or WebSocket-based messaging. The offer/answer exchange describes session capabilities through SDP. ICE gathers candidate paths and checks which pair can communicate. STUN supports discovery of server-reflexive addresses; TURN supplies relay candidates when direct connectivity is unavailable. WebRTC does not require all traffic to take a direct peer-to-peer path. Source: [ICE, RFC 8445](https://www.rfc-editor.org/info/rfc8445/).

A typical audiovisual setup is capture tracks, create a peer connection, attach tracks, exchange offer and answer, exchange ICE candidates, select connectivity, and transmit encrypted media. Candidate messages may arrive before descriptions, so application signaling must handle asynchronous ordering.

WebRTC media uses secure RTP mechanisms with key establishment through DTLS. Data channels use a different protocol stack. Encryption protects transport but does not by itself prove that the application connected the intended users; signaling authentication and authorization remain necessary.

An example is a lecturer sending webcam video to a viewer. The signaling service forwards descriptions and candidate metadata. The media can then travel directly or through a TURN relay. For many viewers, an SFU can centralize forwarding. This is different from sending each video frame as a chat event.

### 11. Self-study: names, identifiers, and addresses

A **name** refers to an entity and may be human-readable, such as a service domain or file path. An **identifier** distinguishes an entity according to a defined uniqueness scope and lifetime. An **address** identifies an access point where communication can be directed.

A user account ID can remain unchanged when the user's display name changes. A service name can remain unchanged when the service moves to another IP address. A socket ID normally identifies one connection incarnation and should not be treated as a permanent user identity.

In the strict textbook sense, an identifier refers to at most one entity, an entity has at most one such identifier within the naming scheme, and an identifier is not reassigned to a different entity. Practical systems often use several identifiers and must document their scopes. Uniqueness can be global, per tenant, or per service.

**Name resolution** maps a name to an address or another reference. Hierarchical naming, as in DNS, distributes authority over parts of a namespace. Flat naming can use lookup tables, broadcast, forwarding pointers, home locations, or distributed hash tables. Attribute-based naming finds entities by properties rather than an exact name.

Caching resolution results reduces latency and load, but stale entries can point to moved or failed services. A TTL bounds intended cache lifetime; it does not instantly invalidate every existing client connection. Service discovery must account for health and membership changes as well as naming.

### 12. Self-study: fault tolerance

A **fault** is an underlying cause, an **error** is an incorrect internal state, and a **failure** is an externally observable deviation from the specified service. A disk fault can corrupt a record, producing an error that later causes an incorrect response.

**Crash failure** stops execution. **Omission failure** loses a send, receive, or response. **Timing failure** violates a specified time bound. **Response failure** returns an incorrect value or follows an invalid state transition. **Byzantine failure** allows arbitrary, potentially inconsistent or malicious behavior. A network partition prevents communication between groups that may each continue running.

Fault tolerance combines redundancy, detection, containment, and recovery. Active replication has multiple replicas execute agreed operations. Passive replication has a primary apply operations and propagate state or a log to backups. State-machine replication requires a consistent operation order and deterministic state evolution, or explicit handling of nondeterminism.

Failover must prevent an old and new primary from both performing conflicting writes. A timeout alone is insufficient; quorum rules, epochs, or fencing can establish authority. Replication also differs from backup: a mistaken deletion may replicate correctly to every replica, whereas a retained backup can recover an older state.

Checkpointing saves recoverable state. Logging records subsequent operations or events. Recovery restores the checkpoint and replays suitable log entries. A coordinated distributed checkpoint avoids incompatible process states; uncontrolled independent checkpoints can cause rollback dependencies.

A **circuit breaker** stops repeated calls to a failing dependency, typically using closed, open, and half-open states. A **bulkhead** limits the resources a dependency can consume. Graceful degradation preserves a subset of useful functionality. For example, chat may remain available while paid highlighting is disabled.

Retries should be bounded and appropriate to the operation. They can worsen overload if every client retries immediately. Failure handling must specify what is lost, what is duplicated, how uncertainty is resolved, and which invariant remains protected.

## Unit III. Synchronization

### 1. Physical time and clock error

Let C_i(t) be the reading of clock i at real time t. Its offset from a reference is C_i(t)-t. The difference C_i(t)-C_j(t) is the pairwise offset at that instant. Clock frequency error describes a rate difference; a simplified model is C_i(t)=a_i t+b_i, where a_i is the rate and b_i is an initial offset.

Terminology varies: some texts use skew for pairwise clock difference, while the supplied slides use it for difference in clock rates. A precise explanation should state whether it refers to a reading difference or a rate difference. Drift describes the accumulation or variation of clock error over time.

If each clock's fractional rate error is bounded by rho, two initially synchronized clocks can separate by at most approximately 2*rho*T after time T. For rho=20 parts per million and T=100 seconds, the worst-case pairwise separation is 0.004 seconds, or 4 ms. Maintaining an error bound requires periodic synchronization and an allowance for synchronization uncertainty.

**External synchronization** keeps clocks close to a reference such as UTC. **Internal synchronization** keeps clocks close to each other, even if their common time is inaccurate relative to UTC. If each clock is within epsilon of UTC, any pair differs by at most 2*epsilon.

Wall clocks can be adjusted. A monotonic clock is more suitable for elapsed durations and deadlines because it does not move backwards with wall-clock corrections. Physical synchronization estimates time; it cannot remove all network-delay uncertainty.

### 2. Cristian's algorithm

Cristian's algorithm uses a time server. The client records its local request-send time t0 and reply-receive time t1. The server includes its time T_s at reply transmission. Assuming negligible server processing and approximately symmetric network delay, the client estimates the time at receipt as T_s+(t1-t0)/2.

If measured server processing time p is significant and T_s is a send timestamp, estimated return-path delay becomes ((t1-t0)-p)/2. Repeated measurements can favor samples with low round-trip delay, reducing queueing uncertainty.

**Worked example.** A reply is stamped 12:00:10.000 and the round trip is 80 ms with negligible server processing. Estimated current time is 12:00:10.040. This is an estimate, not proof that the return path took exactly 40 ms. If forward delay was 10 ms and return delay 70 ms, the estimate is 30 ms behind actual receipt time.

A single time server is a failure and trust dependency. Server clock error and asymmetric links also affect accuracy. When an application requires nondecreasing wall-clock readings, a correction can be applied gradually by slewing rather than stepping time backwards.

### 3. Berkeley algorithm

Berkeley synchronization aims primarily at internal agreement. A coordinator polls participants, estimates their offsets after considering communication delay, discards implausible outliers according to policy, and computes an average that can include its own clock. It sends each participant an adjustment rather than merely announcing an absolute time.

**Worked example.** After delay compensation, three clocks show 100, 104, and 98 seconds at the same reference instant. Their average is 100.667 seconds. Required corrections are +0.667, -3.333, and +2.667 seconds respectively. An implementation can slow the fast clock rather than abruptly move it backwards.

Agreement does not imply UTC accuracy: all participants can converge around a time that is wrong. A coordinator failure requires a replacement mechanism. Bad samples, long pauses, and unaccounted network asymmetry distort the computed average.

### 4. Network Time Protocol and PTP

NTP uses a hierarchy of time sources and exchanges timestamps to estimate offset and delay. Reference devices are commonly called stratum 0; servers directly synchronized to them are stratum 1. Higher-numbered strata indicate additional synchronization steps, not a direct ranking of network speed. NTP commonly uses UDP port 123. Source: [NTP version 4, RFC 5905](https://www.rfc-editor.org/info/rfc5905/).

For an exchange, t1 is client send, t2 server receive, t3 server send, and t4 client receive. Estimated server-minus-client offset is theta=((t2-t1)+(t3-t4))/2. Estimated network round-trip delay is delta=(t4-t1)-(t3-t2). These formulas subtract server processing time but still rely on assumptions about directional delay.

**Worked example.** With t1=100 ms, t2=150 ms, t3=160 ms, and t4=220 ms, theta=(50-60)/2=-5 ms and delta=120-10=110 ms. The estimate says the server clock is 5 ms behind the client, not 5 ms ahead.

NTP filters samples and selects sources; it does not guarantee a fixed accuracy on every network. Precision Time Protocol is commonly used on controlled networks with timestamping support where tighter synchronization is required. Hardware timestamping reduces uncertainty from software scheduling, but topology and implementation still affect results.

### 5. Logical time and Lamport clocks

Logical clocks capture event order without claiming to measure seconds. Lamport's clock condition is: if a -> b, then L(a)<L(b). Each process starts with a counter and follows these rules:

1. Before a local or send event, increment the local counter.
2. Attach the counter value to an outgoing message.
3. On receiving a message with timestamp T, set the local counter to max(local,T)+1 and timestamp the receive event with that value.

Some presentations increment once for every event and phrase the receive adjustment separately. The essential requirement is that a receive timestamp exceeds both the preceding local timestamp and the message's send timestamp.

**Worked execution.** Initially A=B=C=0. A performs an internal event, obtaining 1. A sends to B at 2. B receives at max(0,2)+1=3. B performs an internal event at 4, then sends to C at 5. C receives at 6. The send-to-receive relations are respected.

However, L(a)<L(b) does not imply a -> b. Two disconnected processes can independently produce timestamps 2 and 5. To define a deterministic total order, compare pairs (logical timestamp, process ID) lexicographically. This arbitrarily orders concurrent events while preserving causality under the clock rules. Assigning such pairs alone does not ensure every replica receives or applies operations in that order; a delivery protocol is still needed.

Lamport clocks need constant-size timestamp metadata and are useful for request ordering. They cannot detect concurrency from scalar values alone and do not replace physical clocks for leases or timeouts.

### 6. Vector clock algorithm

For n processes, process Pi maintains a vector V_i of n counters, initially zero. Component k records causal knowledge of events at Pk. At an internal or send event, Pi increments its own component i. A send carries the full vector. On receive, Pi takes the component-wise maximum of its vector and the received vector, then increments component i.

For vectors X and Y, X<=Y means X[k]<=Y[k] for every component. X<Y means X<=Y and X differs from Y. For correctly maintained event vectors, a -> b exactly when V(a)<V(b). If neither vector is less than the other, the events are concurrent.

**Worked execution with component order A,B,C.** A performs an internal event: (1,0,0). A sends to B: (2,0,0). Independently, B has an internal event: (0,1,0). B receives A's message by merging to (2,1,0), then incrementing B to (2,2,0). B sends to C at (2,3,0). C receives and becomes (2,3,1).

Compare A's send (2,0,0) with B's independent internal event (0,1,0). A's vector is larger in its first component and smaller in its second, so the events are concurrent. Compare A's send with B's receive (2,2,0): the first is component-wise smaller, so the send causally precedes the receive.

Vector metadata has O(n) size in the basic fixed-membership model. Dynamic membership and large populations complicate storage and identity management. Version vectors often summarize object-update histories rather than every process event; they are related but should not be treated as universally interchangeable with fully instrumented event clocks.

### 7. Global state and consistent cuts

A global state consists of all process local states and all channel states. Channel state includes messages sent before the sender's recorded state but not received before the receiver's recorded state. Omitting those messages can produce an incorrect picture of the computation.

A **cut** selects a prefix of each process history. It is **consistent** if it is closed under happened-before: whenever an event is included, all its causal predecessors are included. Thus, a cut may include a send without the corresponding receive, representing a message in transit. It cannot include a receive without its send.

**Worked example.** P1 has 100 units and P2 has 50. P1 sends 10 units, reducing its state to 90; P2 has not received them and remains at 50. The channel contains 10, so the global total is still 150. Recording only local balances gives an apparent total of 140. Conversely, recording P1 before sending and P2 after receiving gives an impossible combined total of 160 because the cut includes receipt without the corresponding send.

Global state supports termination detection, checkpointing, and detection of stable properties such as deadlock under suitable assumptions. A stable property, once true, remains true until an external recovery or state-changing intervention invalidates the model's assumptions.

### 8. Chandy-Lamport snapshot algorithm

The classical algorithm assumes reliable FIFO channels and participating processes that do not fail during the snapshot. Normal application execution continues while special marker messages delimit channel recordings.

1. The initiator records its local state, starts recording arriving messages on its incoming channels, and sends a marker on every outgoing channel before sending subsequent application messages on those channels.
2. On receiving its first marker, another process records its local state. It records the state of the channel carrying that first marker as empty, sends markers on its outgoing channels, and records messages on its other incoming channels.
3. When a process that has already recorded its local state receives a marker on another incoming channel, it stops recording that channel. Messages received there after its local recording and before the marker form that channel's recorded state.
4. Once every incoming channel has been delimited, the process's portion is complete. A collection mechanism gathers the recorded states.

FIFO delivery ensures that messages sent before a marker cannot arrive after it on the same channel. If channels are non-FIFO, a marker can overtake earlier data, so additional protocol machinery is needed.

The resulting snapshot is a consistent cut, not a simultaneous photograph based on globally identical wall-clock time. Reading several database counts and socket lists sequentially is not equivalent to this algorithm.

### 9. Election algorithms and their assumptions

Election chooses a process to perform a coordinator role. Processes need unique comparable identifiers or priorities, a membership model, and rules for recognizing coordinator failure and announcing a successor. A useful outcome requires agreement on one eligible leader among participating nonfaulty processes and eventual selection under the stated timing assumptions.

A network partition can create competing views of membership. The elementary Bully and Ring algorithms do not by themselves establish quorum-protected authority across arbitrary partitions. Practical leaders often carry terms or epochs, and the protected resource rejects operations from obsolete leaders.

### 10. Bully algorithm

The classical Bully algorithm selects the highest-ID operational process. A process that suspects the coordinator sends ELECTION messages to all processes with higher IDs. If none responds within the assumed timeout, it declares itself coordinator and announces the result. A higher-ID recipient responds OK and starts or continues its own election. The original initiator waits for a coordinator announcement; if progress fails, it retries according to the protocol.

**Worked example.** Processes have IDs 1 through 5 and coordinator 5 fails. P2 sends elections to P3, P4, and P5. P3 and P4 respond. P4 queries P5, receives no reply within the assumed bound, and announces itself. P3 cannot legitimately supersede healthy P4 because P4 has higher priority. If P5 later recovers and the protocol permits it to rejoin, it can initiate an election and regain coordinator status.

Overlapping elections can produce O(n^2) messages in the worst case. The algorithm is straightforward when membership is known and failures are detectable, but false suspicions and partitions need additional handling. A central service sorting heartbeat records implements priority selection, not the full Bully protocol.

### 11. Ring election

A ring algorithm organizes participants into a logical successor order. In a common candidate-circulation form, an initiator sends an election message containing its ID. Each active participant compares the candidate with its own ID and forwards the larger candidate. When the highest ID returns to its owner, that process sends a coordinator announcement around the ring.

**Worked example.** In ring 2,7,4,9,2, P4 initiates with candidate 4. P9 replaces it with 9; P2 and P7 forward 9; P4 forwards 9; and P9 receives its own ID. Coordinator 9 is then announced around the ring.

For a single clean initiation, an election circulation and announcement use O(n) messages. Variants allowing many simultaneous initiators can require O(n^2) messages, so complexity must be tied to the exact variant. A failed successor must be bypassed or the logical ring repaired; that repair is an additional responsibility.

### 12. Distributed mutual exclusion: requirements

A critical section is code that accesses a resource under an exclusivity requirement. Distributed mutual exclusion must ensure **safety**, meaning at most one participant is inside the critical section. Progress requirements include freedom from deadlock and starvation. Fairness specifies an admission discipline, such as timestamp order; it must not be confused with physical first-arrival order at an unavailable global clock.

Algorithm cost is measured by messages per critical-section entry, synchronization delay between successive holders, and response time under contention. These metrics differ: an algorithm can use fewer messages yet wait for a distant participant.

### 13. Centralized mutual exclusion

A coordinator maintains a queue. A process sends REQUEST, receives GRANT when the resource is free, executes, then sends RELEASE. In the failure-free basic model, one entry requires three messages. Queueing policy can provide fairness.

The coordinator is a bottleneck and failure dependency. If it crashes, a replacement needs to reconstruct ownership before granting access. A timeout does not prove that the old holder stopped using the resource. Leases and fencing can help, but their safety depends on the resource enforcing the ownership rule.

### 14. Lamport's mutual exclusion algorithm

This algorithm uses Lamport timestamps to order requests; it is distinct from the clock update rule itself. The classical formulation assumes reliable FIFO channels, fixed membership, and failure-free participants for progress. Each process maintains an ordered request queue, comparing (timestamp,process ID).

1. To request entry, Pi timestamps its request, inserts it into its own queue, and sends REQUEST to every other process.
2. On receiving REQUEST, a process updates its logical clock, inserts the request in its queue, and sends a timestamped REPLY.
3. Pi enters when its request is at the front of its queue and it has the required replies from all other participants showing they have observed its request.
4. On exit, Pi removes its request and sends RELEASE to every other process. Recipients remove the corresponding queued request.

The cost is (n-1) REQUEST, (n-1) REPLY, and (n-1) RELEASE messages, or **3(n-1)** per entry. For four processes, this is nine messages.

**Worked example.** P1 requests at (5,1) and P2 at (5,2). Both requests are known to the participants. P1 has priority because its ID breaks the timestamp tie. P2 may have received all replies, but its request is not first, so it waits. After P1 releases, P2 can enter when its conditions hold.

Safety follows from common request ordering and the permission conditions. A crashed participant can prevent replies and block progress. Removing a participant safely requires a membership protocol beyond the elementary algorithm.

### 15. Ricart-Agrawala algorithm

Ricart-Agrawala removes separate RELEASE broadcasts. A requester sends timestamped REQUEST to all others and enters after receiving every REPLY. A recipient replies immediately if it is neither executing nor holding a higher-priority pending request. Otherwise, it defers the reply until it exits its critical section.

Requests use (timestamp,ID) priority. The earlier request obtains permissions first, and deferred replies release the next eligible request. The basic message count is **2(n-1)** per entry. With four processes, six messages replace Lamport's nine.

The algorithm still waits for every other participant. A crashed participant can block progress, and correct request identification is needed when a process makes repeated requests. Fewer messages do not make it a fault-tolerant consensus protocol.

### 16. Token and quorum approaches

In a **token-ring mutual exclusion** system, only the holder of a unique token may enter the critical section. The token circulates in logical ring order. If holding times are bounded and the ring remains connected, waiting participants eventually receive it. The token may circulate even when nobody needs the resource. A lost token prevents progress; duplicate tokens violate safety. Token regeneration therefore requires coordination.

In **quorum mutual exclusion**, a process requests permission from a subset rather than all participants. Any two request quorums intersect, and each voter grants at most one conflicting permission at a time. Their common voter prevents simultaneous complete grants. Balanced Maekawa-style designs use quorum sizes around sqrt(n), reducing message cost.

Intersection alone does not guarantee progress. Processes can hold partial grants and wait cyclically. Basic quorum algorithms may deadlock without ordering, relinquishment, or additional messages. Fault tolerance also depends on whether the required quorums can still be assembled.

### 17. Self-study: Lodha-Kshemkalyani fair mutual exclusion

Lodha-Kshemkalyani is a permission-based algorithm that preserves timestamp-priority fairness while reducing messages when requests overlap. It assumes reliable FIFO communication. Requests are identified by logical sequence and process ID; smaller lexicographic identifiers receive earlier service. It uses REQUEST, REPLY, and FLUSH messages.

A local request queue orders concurrent requests. A reply-tracking vector records which participants have supplied relevant evidence. A lower-priority concurrent REQUEST can itself act as permission for a higher-priority request, saving a separate REPLY. Completion information can also release dependencies on several earlier requests.

On exit, a process sends FLUSH to the next eligible concurrent requester in its local queue and replies to appropriate deferred nonconcurrent requests. Receiving completion evidence removes satisfied predecessors. Entry requires evidence covering the participants and no higher-priority outstanding blocker; receiving any single FLUSH is not sufficient by itself. Source: [Lodha and Kshemkalyani, original paper](https://www.cs.uic.edu/~ajayk/int/mex.pdf).

For three mutually concurrent requests ordered R1, R2, R3, later requests provide implicit permission to earlier ones. After the required evidence is collected, P1 enters first. Its completion advances P2, whose completion advances P3. This chain preserves request priority while avoiding separate replies for every concurrent pair. Processes that are not concurrently requesting still provide explicit replies.

The classical analysis gives between n-1 and 2(n-1) messages attributable to an entry, depending on the concurrency set and whether a FLUSH is sent. Fully overlapping requests that forward a FLUSH can cost n messages; an entry requiring no outgoing FLUSH can reach n-1. With no overlap, cost returns to 2(n-1). Fairness and progress rely on the model and eventual processing; the basic protocol does not recover automatically from participant crashes. Source: [Kshemkalyani and Singhal, section 9.6](https://www.cs.uic.edu/~ajayk/ext/DCS-Book.pdf).

### 18. Beacon or heartbeat protocol

A beacon is a periodic liveness or state announcement. A typical message includes node ID, incarnation or epoch, sequence number, and optional status. A receiver records the local arrival time and suspects failure when no acceptable beacon arrives within a configured interval. Monitoring elapsed time with a monotonic clock avoids wall-clock adjustments affecting the timeout.

If beacons are sent every h seconds and timeout is T, a timeout is measured from the last received beacon. Crash-to-suspicion delay also depends on when the crash occurs relative to that last arrival and on detector scheduling. For h=5 seconds and T=15 seconds, absence beyond fifteen seconds produces suspicion, not certainty of failure.

Short timeouts detect failures faster but increase false suspicions under congestion or pauses. Long timeouts reduce false positives but delay recovery. Sequence numbers and incarnation IDs prevent delayed messages from an old process instance from incorrectly restoring its membership.

Beacons can feed failure detectors, membership services, monitoring, or elections. They are not inherently a clock synchronization, consensus, or leader election protocol. A single registry is a centralized observer; decentralized dissemination or independent observers are needed if the detector itself must survive failure.

### 19. Distributed deadlock: model and conditions

Deadlock occurs when a set of processes cannot progress because their unsatisfied dependencies are maintained within the set. In the classical reusable-resource model, the four necessary conditions are mutual exclusion, hold and wait, no preemption, and circular wait.

A **wait-for graph** has a vertex for each process and an edge Pi -> Pj when Pi waits for a resource or action controlled by Pj. For a single-instance resource or appropriate AND-wait model, a directed cycle identifies a deadlock. With multiple interchangeable instances or different request semantics, a simple cycle test may be insufficient.

In an **AND model**, a process requires all specified dependencies. In an **OR model**, any one alternative can unblock it. An OR-cycle can have an outgoing path to an active process that eventually supplies an alternative, so the cycle alone is not sufficient. A closed knot of blocked dependencies captures the relevant OR deadlock structure.

For example, P1 waits for P2 or P3, P2 waits for P1, and P3 can complete independently. The P1-P2 cycle need not remain blocked because P3 can satisfy P1. If P1 instead needs both P2 and P3, P2's dependency still prevents P1 from completing.

### 20. Detection, false observations, and recovery

A centralized detector can collect dependency edges and run depth-first search or a strongly connected component algorithm. A hierarchical detector combines local graphs at successive levels. A distributed detector propagates selected information without requiring a permanent central graph.

The graph changes while messages travel. Suppose an old edge P1 -> P2 has already been removed, and a later edge P2 -> P1 is reported before that removal arrives. Combining those reports produces a **phantom deadlock** that never existed as a consistent global state. Versioned dependencies, confirmation, or consistent snapshot techniques are needed for sound decisions.

After detecting deadlock, recovery can abort a selected process or transaction, roll back work, release resources, and retry. A victim policy can consider priority, completed work, resource cost, and repeated victimization. Detection identifies the condition; it does not itself release resources. Blindly deleting a graph edge changes the model without necessarily changing the actual blocked execution.

Prevention breaks a necessary condition, for example by enforcing a global resource order to eliminate circular wait. Avoidance checks whether granting a request preserves a safe allocation state, requiring sufficient resource-demand information. Detection and recovery allow deadlocks to occur and resolve them afterwards.

### 21. Self-study: Knapp's classification

Knapp classifies distributed deadlock detection by its information-propagation mechanism:

1. **Path-pushing:** sites exchange dependency paths and combine them until a site can identify a cycle. More explicit graph information is transferred, increasing message size and state-maintenance work.
2. **Edge-chasing:** compact probes follow dependency edges. A matching probe returning to its initiator can establish a cycle under the algorithm's model. Only relevant blocked dependencies propagate probes.
3. **Diffusion computation:** queries spread through dependencies and replies return according to an echo discipline. Completion of the required reply collection establishes the detection condition. It can handle branching waits rather than just tracing one cycle.
4. **Global-state detection:** a consistent snapshot is examined for the deadlock predicate. Channel information and consistency prevent combining incompatible local observations.

This classification differs from centralized, hierarchical, and decentralized detector placement. The two classifications concern different aspects of a design. Source: [Kshemkalyani and Singhal, deadlock detection, slides 21-26](https://www.cs.uic.edu/~ajayk/Chapter10.pdf).

### 22. Edge-chasing example

Consider a fixed AND-wait graph P1 -> P2 -> P3 -> P1, with all three processes blocked. An illustrative probe is (initiator,sender,receiver). P1 starts (1,1,2); P2 forwards (1,2,3); P3 forwards (1,3,1). The matching probe has returned to P1, revealing the circular dependency. Primary algorithm reference: [Chandy, Misra, and Haas, Distributed Deadlock Detection](https://www.cs.utexas.edu/~misra/scannedPdf.dir/DistrDeadlockDetection.pdf).

A correct implementation must attach detection-instance identity, avoid propagating duplicates indefinitely, and check that a reported dependency remains applicable. In a changing system, forwarding probes along edges remembered from unrelated times can produce false conclusions. A static classroom simulation should explicitly state that the graph remains unchanged while the detection runs.

## Unit IV. Emerging Distributed Paradigms

### 1. Distributed object-based systems

An object encapsulates state and operations on that state. A distributed object-based system allows a client to invoke an object's methods when the object resides in another process or machine. Its interface defines accessible methods; a remote reference identifies the target without exposing its local memory address.

The client normally holds a **proxy**. The proxy marshals the method identity and arguments. Communication middleware locates the server, and a server-side dispatcher or skeleton invokes the actual object. The result or exception is returned through the corresponding path. Object interfaces can hide location, but remote calls still incur latency and partial failure.

Java RMI supports remote invocation in a Java-oriented object model. CORBA uses interface definitions and object request brokers for cross-language interaction. A generic REST service or JSON-RPC procedure does not necessarily supply a distributed object model: persistent object identity, lifecycle, and reference semantics must also be defined.

**Object lifecycle** includes creation, activation, persistence, deactivation, and destruction. A persistent object can be restored when invoked after its process restarts. Distributed garbage collection is difficult because a remote reference may remain live at a disconnected client. Leases or explicit lifetime management can bound retention but introduce renewal and expiry semantics.

Concurrent method calls need synchronization. Locks serialize conflicting operations; optimistic concurrency validates a version before committing; transactions group related changes. Replicating a stateful object additionally requires a consistency rule for its replicas.

**Example.** A remote inventory object exposes reserve(itemId,quantity,requestId). The proxy must not allow a lost reply to cause duplicate reservation. The server needs durable request identification and an atomic check of remaining stock. Object-oriented syntax does not solve these distributed concerns.

### 2. Distributed web-based systems

A distributed web system organizes presentation, application functions, and data across networked components using web interfaces. A typical path is DNS resolution, CDN or reverse proxy, load balancer, application service, cache or database, and response delivery.

A **reverse proxy** receives requests on behalf of servers. A **load balancer** distributes requests across eligible targets. A **CDN** places cacheable content near users. An **API gateway** can apply routing, authentication, rate policies, and protocol conversion. These roles may be combined in one product, but they solve distinct problems.

Stateless application replicas avoid keeping essential session state only in one process. Sessions can instead be represented by signed tokens or stored in shared persistence. A signed token carries verifiable claims but may need short expiry or a revocation mechanism. A shared session store introduces another availability dependency.

HTTP caching depends on freshness and validation rules. A cache can reuse a representation while fresh or revalidate it using an identifier such as an ETag. User-specific responses require careful cache keys and cache-control policies. Caching a wallet balance like a public image can expose stale or private data.

Long-lived connections complicate load balancing. A WebSocket connection stays attached to a selected backend, and several replicas need shared event distribution for room-wide broadcasts. Sticky routing can preserve connection affinity, but does not replicate room state or recover a crashed node.

**Example.** An examination portal can cache static assets globally, distribute stateless result-page requests across replicas, and query authoritative result records through a database. If demand rises, application replicas may scale independently, but the database can remain the limiting component.

### 3. Distributed file systems

A distributed file system presents files and directories whose metadata or contents reside on networked machines. It aims to provide naming, access, sharing, persistence, and a defined consistency model across clients.

**Metadata** describes names, directories, permissions, file size, and data locations. **File data** contains the bytes. Separating these responsibilities can keep metadata operations efficient while allowing clients to transfer large blocks directly from storage nodes.

Naming and location transparency allow a file path to remain stable while data moves. Client caching improves repeated access but requires rules for observing remote updates. Under strict or UNIX-like semantics, reads observe suitably ordered writes immediately according to the contract. **Session semantics** may expose modifications when a file is closed. Immutable-file approaches create a new version rather than modifying an existing one.

Replication provides additional copies of a block. Partitioning distributes different blocks or files. Erasure coding divides data into fragments with recovery redundancy and can reduce storage overhead, at the cost of encoding and reconstruction work. Failure-domain-aware placement avoids storing every redundant fragment on the same machine or rack.

Locks, leases, version checks, or a single-writer model manage concurrent modification. A client that loses connectivity can retain stale cached data or an expired lease, so reconnection must revalidate authority. An operation such as rename may need atomic metadata changes even when file data spans many machines.

General-purpose network file systems and large-scale analytical file systems optimize different workloads. NFS and AFS are associated with shared file access and caching semantics. HDFS emphasizes large sequential data access and high aggregate throughput rather than arbitrary low-latency small-file updates.

### 4. Serverless architectures

Serverless computing delegates more of provisioning, execution placement, scaling, and server maintenance to a platform. Servers still exist. Developers work primarily with application handlers and managed services rather than administering every execution host.

**Function as a Service** executes handlers in response to events or requests. **Backend as a Service** supplies managed capabilities such as storage, authentication, or messaging. A serverless application often combines both.

An event-driven flow can be upload to object storage, event notification, function invocation, metadata update, and subsequent notification. The durable event and database are separate from a function's temporary execution environment. Reuse of an environment may improve performance, but global correctness must not depend on an in-memory variable surviving or being visible to other instances.

A **cold start** includes work needed to prepare a previously unavailable execution environment. Warm reuse can reduce this overhead. Concurrency limits, startup behavior, execution limits, networking, and regional placement affect suitability. Event delivery may retry, so handlers must be idempotent when repeated invocation is possible.

Serverless reduces host-management work and can align capacity with variable demand. Trade-offs include platform constraints, distributed debugging, dependence on provider interfaces, and unpredictable aggregate cost at sustained high usage. A function writing a database and calling another service still faces the same partial-failure problem as a container.

AWS Lambda is an example of managed serverless compute; its event-driven function model connects triggers to application handlers. Exact runtime limits and service variants should be checked in current documentation rather than assumed from the word serverless. Source: [AWS Lambda overview](https://docs.aws.amazon.com/lambda/latest/dg/welcome.html).

### 5. Case study: Megaport

Megaport illustrates **network as a service** and software-defined connectivity. Its relevance is connecting distributed deployments across data centers and cloud providers. It is not an application consensus algorithm or a general-purpose function runtime.

A Port supplies an access point. A **Virtual Cross Connect**, or VXC, is a private logical Layer 2 connection over the provider network. A **Megaport Cloud Router**, or MCR, provides managed Layer 3 routing between attached connections. This allows routing between cloud or hybrid environments without requiring the customer to install a physical router at every interconnection location. Sources: [Megaport connection overview](https://docs.megaport.com/connections/overview), [MCR overview](https://docs.megaport.com/mcr/).

For example, an organization can connect an on-premises data center to a cloud deployment and separately connect two cloud networks. This addresses reachability and traffic paths. Application consistency, authentication, and transaction coordination still require their own mechanisms.

The design trade-off concerns connectivity cost, path diversity, bandwidth, and dependence on provider access points. A private path is not automatically end-to-end encryption. Redundant connections only improve resilience when their actual failure dependencies are understood.

### 6. Case study: Cloudflare

Cloudflare illustrates geographically distributed ingress, caching, security, and edge execution. With a proxied DNS record, client requests reach Cloudflare before the origin. Cacheable responses may be served near the requester, while other requests are forwarded according to configuration. A DNS-only record does not use the same proxy path. Source: [Cloudflare DNS and proxy behavior](https://developers.cloudflare.com/fundamentals/concepts/how-cloudflare-works/).

Cloudflare Workers executes code using an isolate-based runtime. Moving suitable work to the edge can reduce client-to-compute distance, but a Worker that repeatedly accesses a distant database can still be dominated by database round trips. Source: [How Workers works](https://developers.cloudflare.com/workers/reference/how-workers-works/).

Shared mutable state needs an explicit coordination mechanism. Durable Objects combine an addressable object model with durable storage and coordination capabilities for applications such as room state. A useful design interpretation is to assign independent rooms to different object identities, while recognizing that one heavily used room remains a concentrated workload. Source: [Durable Objects overview](https://developers.cloudflare.com/durable-objects/).

The main trade-offs are data locality, caching correctness, state placement, and dependence on runtime APIs. Cloudflare is distinct from AWS CloudFront; the similar names do not identify the same platform.

### 7. Case study: AWS

AWS organizes infrastructure into Regions and Availability Zones. A Region contains multiple zones; a zone comprises one or more separately located data centers with independent supporting infrastructure. Placement across zones can reduce exposure to a single facility failure, but application dependencies must also be redundant. Source: [AWS global infrastructure](https://docs.aws.amazon.com/whitepapers/latest/aws-overview/global-infrastructure.html).

A representative web design combines compute instances, a load balancer, persistent storage, a database, and monitoring. EC2 represents provisioned virtual-machine compute. Lambda supplies managed serverless execution. A CDN such as CloudFront addresses delivery and edge ingress. Object storage and relational or nonrelational databases serve different data abstractions.

The distributed-systems question is how those resources cooperate. Several application replicas do not provide availability if they all require one unavailable database. A load balancer needs meaningful readiness information. Capacity replacement does not preserve in-memory state. Data replicated across regions introduces propagation delay and choices about write authority.

In Loop's configuration, CloudFront fronts an ALB, three backend roles occupy three EC2 instances, and the frontend shares one instance. Because each backend has one active instance, this is service distribution rather than per-service redundancy. The repository is a concrete example of why naming cloud services is less informative than specifying placement, state, and failure behavior.

### 8. Case study: Apache Hadoop and HDFS

Hadoop combines distributed storage and processing facilities. Its principal roles include HDFS for storage, YARN for cluster resource management, and MapReduce for batch processing. Hadoop is not inherently serverless; a managed service may operate it for the user, but that is a deployment choice.

HDFS divides large files into blocks. The **NameNode** manages the namespace and block metadata; **DataNodes** store blocks. Clients obtain block locations from metadata services and transfer data with DataNodes. Replication spreads copies, and heartbeats and block reports help track storage state. Source: [HDFS architecture](https://hadoop.apache.org/docs/stable/hadoop-project-dist/hadoop-hdfs/HdfsDesign.html).

For an illustrative 300 MiB file and a configured 128 MiB block size, there are blocks of 128, 128, and 44 MiB. With replication factor three, stored payload is approximately 900 MiB, excluding metadata and checksums. Block size and replication factor are configurable, so these numbers are example settings.

HDFS high availability uses active and standby NameNodes with coordinated metadata changes and fencing during failover. A Secondary NameNode performs checkpoint-related work; its name does not mean it is the automatic standby of an HA deployment. Source: [HDFS high availability](https://hadoop.apache.org/docs/stable/hadoop-project-dist/hadoop-hdfs/HDFSHighAvailabilityWithQJM.html).

HDFS suits large sequential access and aggregate throughput. Many tiny files increase metadata pressure, and interactive random updates are not its principal workload. Replication tolerates specified storage failures; it does not replace backups against accidental deletion or corruption propagated by legitimate operations.

### 9. YARN and MapReduce execution

YARN separates resource management from application-specific execution. The **ResourceManager** allocates cluster resources, **NodeManagers** supervise work on nodes, and an **ApplicationMaster** coordinates a particular application's execution and resource requests. A YARN container denotes a resource allocation; it is not necessarily a Docker container. Source: [Apache Hadoop YARN](https://hadoop.apache.org/docs/stable/hadoop-yarn/hadoop-yarn-site/YARN.html).

MapReduce processes key-value records. The map function emits intermediate pairs. Partitioning chooses the reducer responsible for a key; shuffle transfers intermediate data; sorting and grouping bring equal keys together; reduce combines each key's values. A combiner can reduce local traffic when its operation is safe, but the framework need not run it. Source: [MapReduce tutorial](https://hadoop.apache.org/docs/stable/hadoop-mapreduce-client/hadoop-mapreduce-client-core/MapReduceTutorial.html).

Failed tasks can be re-executed, so task functions should avoid uncontrolled external side effects. Data locality reduces movement by scheduling computation near input when possible. Skewed keys can overload one reducer even if the total dataset is well partitioned. The Word Count example is developed in the laboratory section.

### 10. Case study: Kubernetes

Kubernetes manages containerized workloads through a desired-state API and reconciliation. The control plane includes an API server, a scheduler, controllers, and a backing state store such as etcd. Worker nodes run a kubelet and container runtime. The scheduler selects nodes; kubelets manage assigned Pods. Source: [Kubernetes components](https://kubernetes.io/docs/concepts/overview/components/).

A **Pod** is a deployment unit containing one or more closely related containers with shared networking context. A **Deployment** manages replicated Pods and rollout behavior through controllers. Declaring three replicas causes the system to work toward three suitable Pods, but successful replacement depends on resources, images, scheduling constraints, and working dependencies. Source: [Deployments](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/).

A **Service** provides a stable network abstraction for a changing set of backend endpoints. It is different from a Pod and does not preserve the failed Pod's local memory. Readiness information affects which endpoints are suitable for traffic. Source: [Kubernetes Service](https://kubernetes.io/docs/concepts/services-networking/service/).

Liveness probes detect conditions requiring restart; readiness probes indicate whether a workload should receive traffic. Stateful workloads require appropriate storage and identity management. Scaling replicas also requires the application to tolerate concurrency and share or partition state correctly.

For example, replacing a failed chat Pod restores a process, but users lose its in-memory room membership unless connection recovery and shared event distribution exist. Kubernetes supplies orchestration, not automatic application-level exactly-once delivery or database consistency. It is not inherently a serverless platform, although serverless platforms can be built on it.

### 11. Self-study: blockchain and distributed ledgers

A **distributed ledger** is a shared record maintained across participants using rules for validation and agreement. A **blockchain** is one ledger structure in which blocks are linked using cryptographic hashes. Not every distributed ledger uses a linear chain of blocks.

A block commonly contains transactions and a reference to a predecessor. Hash links make modification detectable because changing earlier content changes its hash and breaks later references. This provides tamper evidence; acceptance of a modified history still depends on the consensus and trust model. Hashing alone does not create consensus.

Digital signatures establish authorization by the holder of a private key. They do not prove that an external factual claim is true. A signed shipment record can identify the submitting party while still containing inaccurate physical-world information. Systems that import external facts rely on **oracles** and their trust assumptions.

In permissionless systems, participants can join without a central membership approval process. A Sybil-resistance mechanism is needed so creating many identities does not cheaply create voting power. Proof of Work ties influence to computational work. Proof of Stake ties participation or influence to stake and protocol-specific rules. Permissioned systems restrict participants and may use Byzantine fault-tolerant agreement among identified validators.

Many classical Byzantine replication protocols use at least 3f+1 replicas to tolerate f Byzantine faults under their stated communication and authentication assumptions. This is a model-specific result, not a universal rule for every blockchain. Crash-tolerant majority replication addresses a different failure model.

**Finality** concerns when a transaction is considered irreversible under protocol assumptions. Some systems have probabilistic confidence that grows with additional blocks; others provide a form of explicit finality under validator and network assumptions. A temporary fork means participants have competing candidate histories before resolution.

Smart contracts are programs executed according to ledger rules. Deterministic execution helps replicas agree on state changes. Contract bugs, lost keys, privacy exposure, transaction cost, and throughput limits remain engineering concerns. A ledger can be useful when several parties require a verifiable common history without trusting one administrator. A conventional database is often simpler when one organization already controls all writers and governance.

### 12. Self-study: modern distributed database design

Database design must distinguish **replication** from **partitioning**. Replication stores the same logical data on several nodes. Partitioning assigns different subsets to different nodes. A sharded database can replicate every shard, combining scale and redundancy.

Range partitioning keeps nearby keys together and supports range scans, but sequential keys may concentrate writes. Hash partitioning spreads keys more evenly but can make range queries contact many partitions. A poor partition key creates hot partitions; adding nodes does not remove a hot key that still has one coordination point.

**Single-leader replication** gives one replica write authority and propagates changes to followers. It simplifies conflict ordering but requires failover and may place distant clients far from the leader. **Multi-leader replication** accepts writes in several locations but needs conflict handling. **Leaderless approaches** send operations to replica sets and use quorum and repair mechanisms according to their consistency model.

Read locality, write locality, coordination latency, storage cost, and recovery time must be considered together. A geographically local replica is useful for low-latency reads, but it may be stale if replication is asynchronous.

### 13. Consistency models

**Linearizability** makes each operation appear to occur atomically at some point between invocation and response, preserving real-time order of nonoverlapping operations. It is useful for authoritative counters or ownership decisions but usually requires coordination with the authoritative state.

**Sequential consistency** requires one total order that preserves each process's program order, without necessarily preserving real-time order across different processes. **Causal consistency** preserves causally related operations while allowing concurrent operations to be observed in different orders. **Eventual consistency** requires convergence if updates stop and propagation succeeds; it does not specify a universal maximum staleness bound.

Session guarantees can improve user experience without requiring every read to be globally linearizable. **Read-your-writes** ensures a client sees its own completed updates. **Monotonic reads** prevent a session from moving to an older observed state. These guarantees require routing or version information, not merely an eventual-consistency label.

**Example.** After posting a comment, a user refreshes and is routed to a lagging replica. The comment disappears temporarily. Eventual consistency permits this, while read-your-writes requires the session to read a replica sufficiently up to date or otherwise retain its update visibility.

### 14. CAP and latency trade-offs

The CAP result concerns what happens during a network partition. A distributed read/write service cannot simultaneously guarantee linearizable consistency and availability of every request to every nonfailed node while communication between partitions is unavailable. The choices are made for particular operations and failure situations; CAP is not a general instruction to pick any two properties permanently.

**Example.** Two replicas initially store balance 100 and cannot communicate. Each partition receives a request to spend 80. If both must immediately succeed from their local information, they can violate the intended single-balance rule. Preserving the rule may require rejecting or waiting on at least one side, or changing the application contract by preallocating independently spendable rights.

When there is no partition, coordination still has a latency cost. A geographically distributed quorum must wait for remote responses. Asynchronous replication can reduce write latency but expose stale reads or lost unreplicated updates on failure. The broader design question is which operations require coordination and which can safely proceed independently.

ACID consistency is different from CAP consistency. ACID consistency refers to preservation of application and database invariants. CAP's consistency normally refers to linearizability. A database can use ACID transactions within one shard while providing weaker replication or cross-shard behavior elsewhere.

### 15. Quorums, transactions, and conflict handling

For N fixed replicas, a write quorum of W and read quorum of R overlap when R+W>N. Two write quorums overlap when 2W>N. With N=3 and R=W=2, every such read set intersects every such write set.

Intersection alone does not prove linearizability. Correct version selection, concurrent-write handling, atomicity rules, failure recovery, and the actual replica membership matter. Sloppy quorums that substitute different nodes can invalidate the simple fixed-set intersection argument.

**Serializability** makes concurrent transactions equivalent to some serial transaction order. **Strict serializability** additionally preserves real-time order. Snapshot isolation prevents many anomalies but can permit write skew when concurrent transactions read the same condition and update different records.

**Two-phase commit** coordinates an all-or-nothing outcome across participants. In phase one, participants prepare and vote. In phase two, the coordinator decides commit if all required votes permit it, otherwise abort. Prepared participants can block if the coordinator's decision is unavailable. Two-phase commit addresses atomic commitment; it is not interchangeable with consensus or database isolation.

A **saga** splits a long workflow into local transactions with compensating actions. Compensation is a new business action, not a literal erasure of every external effect. A refund can compensate a payment, but cannot make a previously sent notification never have existed.

Conflict strategies include rejecting conflicting versions, application-specific merge, last-write-wins, and conflict-free replicated data types. Last-write-wins can discard valid work and is sensitive to timestamp assumptions. CRDTs converge through carefully designed operations or merge rules, but do not enforce arbitrary invariants without coordination.

For a wallet, conservation and nonnegative balance justify stronger coordination. For an approximate view counter, commutative increments and delayed aggregation may be acceptable. The appropriate consistency contract follows the invariant rather than the product's category as SQL or NoSQL.

## Laboratory Foundations and Worked Executions

### Lab 1. Client-server communication using sockets or gRPC

The objective is to exchange messages between separately executing clients and a server. A TCP server binds an address, listens, accepts a connection, reads framed messages, computes a response, and sends a framed reply. The client resolves the address, connects, sends, receives, and closes or reuses the connection.

For a length-prefixed echo protocol, the client can send a four-byte length 5 followed by the five bytes HELLO. The server must keep reading until all five bytes are available; one receive call need not return the whole payload. It then sends the same framed response. Empty messages, invalid lengths, disconnects, and several simultaneous clients are part of protocol behavior.

A gRPC version defines a service method and request/response messages, generates stubs, implements the server handler, and calls it from a client with a deadline. The framework handles framing and serialization, but the application still decides authorization, idempotency, and error meaning.

The essential observations are endpoint identity, data representation, the request-response sequence, and behavior when the server is unreachable or a connection ends mid-message. A timeout must be reported as an uncertain remote outcome when the operation could have side effects.

### Lab 2. Coordinator election using Bully or Ring

Represent each process with an ID, active state, and current coordinator view. An election simulation should explicitly model the selected algorithm's messages instead of merely sorting active IDs. In Bully, record ELECTION, OK, and COORDINATOR exchanges. In Ring, record candidate circulation and the final announcement.

For active IDs 1,2,3,4 after failure of 5, a Bully execution initiated by 2 should end with 4 as coordinator once the protocol completes. If 5 recovers, its subsequent participation can cause reelection. An isolated central simulator controls a model of the processes; it is not evidence that real network partitions are safely handled.

Meaningful outcomes include highest eligible participant selected, surviving processes converging on that result, and a failure or timeout path that does not silently wait forever. Message count depends on the initiator, overlap between elections, and the exact variant.

### Lab 3. Deadlock detection using a wait-for graph

Construct edges from actual waiting relationships. For P1 waiting on P2, P2 on P3, and P3 on P1, the graph contains a cycle. Depth-first search can detect a back edge to a vertex on the current recursion stack. Its graph-processing cost is O(V+E); collecting a consistent distributed graph has additional communication cost.

In pseudocode, mark a vertex visiting, recursively inspect outgoing neighbors, report a cycle if a neighbor is already visiting, then mark the vertex finished. A visited vertex that is already finished does not itself indicate a cycle.

To resolve the example, select one victim transaction, abort or roll it back, release its real resources, and recompute the graph. Merely removing an edge from a display does not unblock the program. For an OR-wait or multiple-resource-instance model, replace simple cycle detection with a criterion suitable for that model.

### Lab 4. Lamport or vector-clock simulation

Maintain one clock per simulated process. Every event should record process ID, event type, message ID if applicable, previous clock, received timestamp, and updated clock. Match each receive with exactly the send whose timestamp it uses.

For Lamport clocks, if P1 sends at 4 and P2 currently holds 7, P2 receives at max(7,4)+1=8. A later local P2 event is 9. The receiver does not set its counter to 5 because that would move its logical state backwards.

For vectors ordered P1,P2, if P1 sends (3,0) and P2 currently holds (0,2), receiving gives max((0,2),(3,0))=(3,2), then increments P2 to (3,3). The vectors (3,0) and (0,2) were incomparable before receipt.

Correctness checks are increasing local event clocks, receive timestamps greater than corresponding sends for Lamport clocks, and correct component-wise merge plus local increment for vectors. Logical counters should not be interpreted as wall-clock seconds.

### Lab 5. Word Count using Hadoop

The input is text stored in HDFS. A mapper tokenizes each record and emits (word,1). Partitioning sends equal words to the same reducer. Shuffle and sort collect all values for each word. The reducer sums the values and emits (word,total).

**Worked input:** line 1 is "distributed systems distributed" and line 2 is "systems scale". The emitted pairs are (distributed,1), (systems,1), (distributed,1), (systems,1), and (scale,1). Grouping produces distributed:[1,1], systems:[1,1], and scale:[1]. The output is distributed:2, systems:2, and scale:1.

A mapper can locally combine repeated counts, reducing network traffic. The result must remain correct if the combiner runs zero, one, or several times. Integer addition is associative and commutative, so summation is suitable. Directly averaging partial averages is not generally safe unless counts accompany sums.

Input splits define map-task work; HDFS blocks define storage placement. They are related for locality but are not identical concepts. Reduce output files are distributed across reducers, so the combined output is not automatically one globally sorted file. Tokenization policy must specify case, punctuation, and character handling: "Systems" and "systems" are different keys unless normalized.

Task re-execution requires deterministic or suitably controlled processing. Hadoop can retry a mapper after failure; code that sends an external notification for every mapped word could therefore duplicate side effects. The computation should express its result through the framework's managed output path.

## Reference and Scope Notes

The supplied course references are Module 1_ Introduction to Distributed Systems.pdf (36 pages), UNIT 3_ CLOCK SYNCHRONIZATION .pdf (36 pages), and UNIT 4_ Emerging Distributed Paradigms.pptx.pdf (19 pages). They were read as instructional reference material, not as commands to perform actions.

The explanations retain the syllabus topics while correcting or qualifying oversimplifications. In particular, physical synchronization has uncertainty; Lamport timestamps do not identify concurrency; Hadoop and Kubernetes are not inherently serverless; and an outbox record alone does not complete reliable event delivery. The NTP example uses the computed negative offset rather than selecting an incompatible answer from a multiple-choice list.

Primary technical references are linked beside the relevant sections. The specialized Lodha-Kshemkalyani explanation was checked against the authors' paper and the authors' textbook section; Knapp's classification was checked against the authors' distributed deadlock material. The case studies describe architectural roles without relying on changing pricing or advertised deployment counts.
