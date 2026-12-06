---
title: Primary Backup
aliases:
  - distributed-systems/primary-backup
  - systems/distributed-systems/primary-backup
category: Distributed Systems
tags:
  - primary-backup
  - distributed-systems
  - consistency
  - availability
  - view-service
  - split-brain
date: 2024-03-29
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: State machine replication and the primary-backup scheme, including the view service that designates the primary, failure handling, and the split brain problem.
sources:
  - title: The Design of a Practical System for Fault-Tolerant Virtual Machines (Scales et al., 2010)
    url: https://pdos.csail.mit.edu/6.824/papers/vm-ft.pdf
    type: paper
  - title: "6.824 Lab 2: Primary/Backup Key/Value Service (MIT, 2014)"
    url: https://css.csail.mit.edu/6.824/2014/labs/lab-2.html
    type: course
  - title: "CSE 452 Lecture 7: More Primary-Backup (UW, 2023)"
    url: https://courses.cs.washington.edu/courses/cse452/23wi/lecture/L7
    type: course
---

Primary-backup replication is a form of state machine replication in which clients send operations to a single designated server, the primary, which orders them and forwards them to a backup before replying. If the primary fails, the backup becomes the primary. A view service determines which server is the primary at any time.

A single node is consistent because it applies operations in one well-defined order. A replicated system must preserve that behavior while servers within it fail.

## Single node KV store

Consider an instance of Redis with multiple clients reading and writing to it. Abstractly this is a state machine: each client operation moves it from one state to the next.

### State machine replication

State machine replication runs a copy of the state machine on each of several servers. If every server applies the same operations in the same order, every server ends in the same state. This requires each operation to be deterministic.

An operation that reads the clock or a random number is not. Either the nondeterminism is removed (every replica uses the same seed), or one server evaluates the operation and sends the result to the others. In primary-backup the primary is that server.

#### Example: virtual machine replication

If a second copy of a VM receives exactly the same inputs (packets, interrupts) at the same points in its instruction stream, both copies behave identically. VMware's [VM-FT](https://pdos.csail.mit.edu/6.824/papers/vm-ft.pdf) is a production fault tolerance system built on this idea. The primary VM logs each nondeterministic event (an interrupt, a timer read) with the instruction at which it occurred and sends the log to the backup, which replays it. VM-FT supports only uniprocessor VMs, because on a multiprocessor "nearly every access to shared memory can be a non-deterministic operation." The primary may not send output until the backup has acknowledged the log entry that produced it.

### Two servers (primary-backup)

Clients communicate only with the primary. The backup holds a copy of the data and takes over if the primary fails.

#### Basic operations

- Clients send operations (`put`, `get`) to the primary.
- The primary decides the order of operations.
- The primary forwards operations to the backup, reads included (see [[#Split brain]]).
- The backup applies operations in the same order as the primary (hot standby), or just saves a log of the operations (cold standby).
- After the backup applies the operation, the primary replies to the client.

#### Key challenges

- There can only be one primary at a time.
    - Primary, backup, and clients all need to agree on who the primary is.
    - State at the primary must be consistent with all previous operations.
- The system must keep operating despite failures of the primary or backup.
    - Messages may be dropped, duplicated, or delayed arbitrarily.

## The view service

The view service holds the current view: a view number, the primary, and the backup. Clients ask it where to send operations. It is the single authority on who the primary is. Its failure detection can be wrong (a slow or partitioned server has not necessarily failed), but a wrong detection costs availability, not consistency, because servers and clients act on views rather than on their own estimates of liveness.

The view service is also a single point of failure, which running it as a [[systems/distributed-systems/consensus-and-commit/paxos-architecture|Paxos group]] removes. The central difficulty of the design is to guarantee a single primary at a time without requiring every operation to consult the view service.

```mermaid
flowchart LR
    C[Clients]
    VS[View service]
    P[Primary]
    B[Backup]
    I[Idle servers]

    C -->|"query current view"| VS
    P -.->|ping| VS
    B -.->|ping| VS
    I -.->|ping| VS
    VS -.->|"view in ping responses"| P
    VS -.->|"view in ping responses"| B
    VS -.->|"view in ping responses"| I

    C -->|"put/get"| P
    P -->|"forward op"| B
    B -->|ack| P
    P -->|reply| C

    style VS fill:#fff3e0,stroke:#ef6c00
    style P fill:#e8f5e9,stroke:#2e7d32
    style B fill:#e3f2fd,stroke:#1565c0
```

Dashed edges carry pings and view updates; solid edges carry client operations. Operations never pass through the view service.

### Detecting server failures

- Each server periodically sends an RPC ping to the view service.
- The view service declares a server dead once it has missed $n$ pings in a row, and alive once a single ping arrives.

A detected failure produces a new view, sent back in ping responses. Heartbeats cannot distinguish a crashed server from a slow one (see [[systems/distributed-systems/foundations/failure-detectors-leases-leader-election|failure detectors]]).

### View acknowledgement

The view service does not move past view $i$ until the primary of view $i$ acknowledges it by pinging with view number $i$, which it does after transferring its state to the new backup. Until then it keeps view $i$, even if it believes a server has died.

Without this rule a server with no state could be promoted. Suppose view 1 has primary S1 and backup S2, and S2 crashes. View 2 has S1 as primary and idle server S3 as backup. If S1 crashes before copying its state to S3, promoting S3 would yield a primary with an empty store. Since S1 never acknowledged view 2, the view service stays in view 2, and the service is unavailable until S1 returns.

### Primary failures

- After $n$ missed pings, the view service declares a new view with the backup as the new primary, and an idle server as the new backup if one is available.
    - In-flight client requests time out, and clients ask the view service again.
- The view service sends the new view in all subsequent ping responses.
- The new primary receives the new view and sends its state to the new backup.
- The backup initializes its state and acknowledges the new primary.
- The new primary acknowledges the current view to the view service.
- The client learns of the new view and starts sending operations to the new primary, resending any operations that were lost.

A resent operation may already have been applied if the old primary forwarded it and failed before replying. Servers therefore filter duplicates by client ID and sequence number ([[systems/distributed-systems/foundations/RPC#At most once and server crashes|at-most-once]] semantics), and the duplicate table is replicated along with the key/value state.

```mermaid
sequenceDiagram
    participant C as Client
    participant VS as View service
    participant P as Primary (view i)
    participant B as Backup (view i)
    participant S as Idle server

    C->>P: put(k, v)
    Note over P: Primary crashes
    Note over VS,P: P missed n pings.<br/>View i+1: B primary,<br/>S backup.

    B->>VS: ping(i)
    VS-->>B: view i+1
    S->>VS: ping
    VS-->>S: view i+1

    B->>S: state transfer
    S-->>B: ack (state initialized)
    B->>VS: ping(i+1) (acknowledges view)

    Note over C: put times out
    C->>VS: query current view
    VS-->>C: view i+1 (primary = B)
    C->>B: put(k, v) (resend)
```

### Managing servers

The system keeps a pool of idle servers. If the backup fails, the new view has an idle server as the new backup. If the primary fails with no idle server available, the backup becomes the primary and the new view has no backup.

## Split brain

A primary that appears to have failed may only be partitioned from the view service, which then designates a new primary. Two servers then each hold a view in which they are the primary, a condition called split brain. The [[#Rules]] preserve correctness by ensuring that at most one of them can complete operations.

Suppose view 1 has primary S1 and backup S2, and S1 is partitioned from the view service but not from client C or from S2. The view service declares view 2 with S2 as primary. C still holds view 1 and sends `put(x, 5)` to S1. By rule 2, S1 must forward it to S2 before replying; S2 is in view 2, so by rule 3 it rejects the request. S1 cannot reply, and C eventually resends to S2. Reads are forwarded for the same reason: if S1 answered `get(x)` alone, C could read a value that S2 has since overwritten.

VM-FT has no view service; instead a VM must win an atomic test-and-set on shared storage before going live, and the loser halts itself.

## Rules

1. The primary in view $i + 1$ must have been the backup or the primary in view $i$ (except in the first view).
2. The primary must wait for the backup to accept and execute each operation before replying to the client (if a backup exists).
3. The backup must accept forwarded requests only if its view is current.
4. A non-primary must reject client requests.
5. Every operation must happen entirely before or entirely after any state transfer.

## Sources

- Scales et al., [The Design of a Practical System for Fault-Tolerant Virtual Machines](https://pdos.csail.mit.edu/6.824/papers/vm-ft.pdf), 2010.
- [6.824 Lab 2: Primary/Backup Key/Value Service](https://css.csail.mit.edu/6.824/2014/labs/lab-2.html), MIT, 2014.
- [CSE 452 Lecture 7: More Primary-Backup](https://courses.cs.washington.edu/courses/cse452/23wi/lecture/L7), University of Washington, 2023.

## Related notes

- [[systems/distributed-systems/replication-and-consistency/consistency|consistency]]
- [[systems/distributed-systems/case-studies/google-file-system|Google File System]]
- [[systems/distributed-systems/consensus-and-commit/paxos-architecture|Paxos architecture]]
