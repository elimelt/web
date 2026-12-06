---
title: Non-Blocking Two Phase Commit
aliases:
  - distributed-systems/non-blocking-two-phase-commit
  - systems/distributed-systems/non-blocking-two-phase-commit
category: Distributed Systems
tags:
  - paxos
  - two-phase-commit
  - distributed-transactions
  - consistency
date: 2024-05-11
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Two-phase commit with the coordinator and every participant run as a Paxos group, so a transaction blocks only during leader failover or after a group loses its majority, with multi-key transactions in a sharded KV store and Spanner's use of the design.
sources:
  - title: "Spanner: Google's Globally-Distributed Database (OSDI 2012)"
    url: https://static.googleusercontent.com/media/research.google.com/en//archive/spanner-osdi2012.pdf
    type: paper
---

Non-blocking two-phase commit runs the [[systems/distributed-systems/consensus-and-commit/two-phase-commit|two-phase commit (2PC)]] protocol with the coordinator and each participant implemented as a [[systems/distributed-systems/consensus-and-commit/paxos-intro|Paxos]] group instead of a single machine, so that failure of a minority of any group's replicas does not block a transaction.

In plain 2PC a participant that has voted yes may neither commit nor abort on its own, because the coordinator may already have decided either way. If the coordinator crashes after collecting the votes and before any participant learns the decision, every participant keeps its locks until the coordinator recovers. A participant that fails before voting blocks no one, since the coordinator times out and aborts ([[systems/distributed-systems/consensus-and-commit/two-phase-commit#Failures and recovery|failures and recovery]] covers the cases).

## Core idea

In the non-blocking variant, the coordinator and each participant is a Paxos group that manages its own shard. Every record 2PC would force to a local disk (a participant's prepare record, the coordinator's decision) is instead appended to the group's replicated log. A group makes progress as long as a majority of its replicas are available, and a new leader reads the log to learn which transactions are prepared and which have been decided.

```mermaid
flowchart TD
    subgraph Plain2PC[Plain 2PC: one machine per role]
        C1[Coordinator ❌ crashed] -.blocked.-> A1[Participant A<br/>holding locks]
        C1 -.blocked.-> B1[Participant B<br/>holding locks]
    end

    subgraph Paxos2PC[2PC on Paxos: each role is a Paxos group]
        subgraph CG[Coordinator group]
            CL[Leader ❌ crashed]
            CR1[Replica ✓]
            CR2[Replica ✓]
        end
        subgraph PA[Participant group A]
            AL[Leader ✓]
            AR1[Replica ✓]
            AR2[Replica ✓]
        end
        subgraph PB[Participant group B]
            BL[Leader ✓]
            BR1[Replica ✓]
            BR2[Replica ✓]
        end
        CG -->|majority elects new leader,<br/>protocol continues| PA
        CG --> PB
    end

    style C1 fill:#f9d0d0,stroke:#c00
    style A1 fill:#fde8c8,stroke:#c80
    style B1 fill:#fde8c8,stroke:#c80
    style CL fill:#f9d0d0,stroke:#c00
```

In the Paxos version, a coordinator crash removes one of three replicas; the surviving majority elects a new leader, which finishes the transaction from the log.

"Non-blocking" here means that no minority failure blocks a transaction. Two limits remain:

- **Failover still stalls the transaction.** Prepared participants wait while a group elects a new leader, so blocking is bounded by failover time instead of repair time. In Spanner, whose leader leases default to 10 seconds, throughput recovered about 10 seconds after a zone's leaders were killed ([Spanner, sections 4.1.1 and 5.2](https://static.googleusercontent.com/media/research.google.com/en//archive/spanner-osdi2012.pdf)).
- **A group that loses its majority blocks as before.** With three groups of five replicas, each group tolerates two failures, so the transaction blocks only if three replicas of the same group fail. With single machines, one coordinator crash at the wrong moment suffices.

The cost is latency. Each logged step becomes a Paxos round to a majority of the group instead of a local `fsync`. A commit has two such steps on its critical path: the participants' prepare records, written in parallel, and the coordinator's decision.

## 2PC on Paxos

1. The client asks the coordinator group to commit
2. The coordinator sends `prepare` to the participant groups
3. Each participant group logs a prepare record and votes yes, or votes no and aborts
4. If every vote is yes, the coordinator logs `commit`; otherwise it logs or presumes `abort`
5. The coordinator sends the decision to the participants and can reply to the client
6. Each participant group logs the decision and releases its locks

A participant's prepare record must hold enough to keep its promise after a leader change: the transaction's writes and the locks they need. Locks taken before `prepare` can live only in the leader's memory, because losing them only forces an abort, which a participant may still choose at that point.

```mermaid
sequenceDiagram
    participant CL as Client
    participant CG as Coordinator group
    participant PA as Participant group A
    participant PB as Participant group B

    CL->>CG: commit request
    CG->>PA: prepare
    CG->>PB: prepare
    Note over PA: log prepare, vote yes<br/>(Paxos-replicated)
    Note over PB: log prepare, vote yes<br/>(Paxos-replicated)
    PA-->>CG: yes
    PB-->>CG: yes
    Note over CG: log commit decision<br/>(Paxos-replicated)
    CG-->>CL: committed
    CG->>PA: commit
    CG->>PB: commit
    Note over PA: log commit, release locks<br/>(Paxos-replicated)
    Note over PB: log commit, release locks<br/>(Paxos-replicated)
```

## Multi-key transactions in a KV store

Consider a KV store with reader-writer locks, in which application code runs on the client. The client makes RPCs to start and end transactions and to read and write values; the store does the locking. Application logic can change without changing the store.

During execution, the client reads and writes each key through the leader of the group that owns it, which acquires the locks. When the client asks to commit, the coordinator runs [[#2PC on Paxos]] across every shard the transaction touched. If the client fails before asking to commit, each shard can abort the transaction and release its locks; once a shard has prepared, only the coordinator's decision releases them.

## Deadlocks

Transactions that lock keys on several shards can form a waits-for cycle that no single shard can see. Transfers between checking and savings show two shapes:

- **Lock upgrade.** Two clients run the same transfer concurrently. Both take read locks on both accounts, then each requests a write lock that the other's read lock prevents.
- **Opposite order.** One client transfers from savings to checking and write-locks savings first; the other transfers from checking to savings and write-locks checking first. Each then waits for the account the other holds.

Distributed stores therefore prevent cycles instead of detecting them. The simplest rule aborts any transaction that would otherwise wait. Wound-wait, which Spanner uses, lets a younger transaction wait for an older one and has an older one abort a younger one ([[systems/distributed-systems/consensus-and-commit/two-phase-commit#Deadlocks across participants|deadlocks across participants]]). Moving shards between groups can deadlock the same way if group A waits for a shard from B before sending one B awaits.

## Spanner

Spanner, Google's multi-datacenter database, runs 2PC over Paxos groups as described in [[#2PC on Paxos]]; F1, a rewrite of Google's advertising backend, is built on it. The client picks one participant group as coordinator; that group takes its write locks but skips the prepare phase, since its own commit record already records its vote ([Spanner, sections 2.1 and 4.2.1](https://static.googleusercontent.com/media/research.google.com/en//archive/spanner-osdi2012.pdf)).

Spanner's read-only transactions take no locks and read a snapshot, but a replica cannot serve reads above the prepare timestamp of a transaction that is prepared but not yet committed, so a slow or failed-over commit also delays snapshot reads at later timestamps on that group ([section 4.2.4](https://static.googleusercontent.com/media/research.google.com/en//archive/spanner-osdi2012.pdf)).

> [!quote] Spanner paper, section 2.3
> "The lack of cross-row transactions in Bigtable led to frequent complaints; Percolator was in part built to address this failing." Against papers arguing that general 2PC is too expensive to support, the authors answer that "we believe it is better to have application programmers deal with performance problems due to overuse of transactions as bottlenecks arise, rather than always coding around the lack of transactions," and that "running two-phase commit over Paxos mitigates the availability problems."
>
> — [Spanner: Google's Globally-Distributed Database (OSDI 2012)](https://static.googleusercontent.com/media/research.google.com/en//archive/spanner-osdi2012.pdf)

## Sources

- [Spanner: Google's Globally-Distributed Database](https://static.googleusercontent.com/media/research.google.com/en//archive/spanner-osdi2012.pdf)

## Related notes

- [[systems/distributed-systems/consensus-and-commit/two-phase-commit|two-phase commit]]
- [[systems/distributed-systems/consensus-and-commit/paxos-intro|Paxos]]
- [[systems/distributed-systems/scaling/sharding|sharding]]
- [[systems/distributed-systems/foundations/clocks|clocks]], for Spanner's commit timestamps
