---
title: Distributed Architectures with Paxos
aliases:
  - distributed-systems/paxos-architecture
  - systems/distributed-systems/paxos-architecture
category: Distributed Systems
tags:
  - paxos
  - distributed-architectures
  - leases
  - bigtable
  - chubby
  - zookeeper
date: 2024-05-06
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: draft
description: Messages per client request and crashes tolerated for a single server, primary-backup with a view server, and Multi-Paxos. A Paxos group used as a lease server runs Paxos once per lease grant or renewal, and the leaseholder serves requests at the cost of primary-backup.
sources:
  - title: Paxos Made Simple (Lamport, 2001)
    url: https://lamport.azurewebsites.net/pubs/paxos-simple.pdf
    type: paper
  - title: The Chubby lock service for loosely-coupled distributed systems (OSDI 2006)
    url: https://static.googleusercontent.com/media/research.google.com/en//archive/chubby-osdi06.pdf
    type: paper
  - title: "Bigtable: A Distributed Storage System for Structured Data (OSDI 2006)"
    url: https://static.googleusercontent.com/media/research.google.com/en//archive/bigtable-osdi06.pdf
    type: paper
  - title: "Leases: An Efficient Fault-Tolerant Mechanism for Distributed File Cache Consistency (Gray and Cheriton, SOSP 1989)"
    url: https://dl.acm.org/doi/10.1145/74850.74870
    type: paper
  - title: "Zab: High-performance broadcast for primary-backup systems (Junqueira, Reed and Serafini, DSN 2011)"
    url: https://ieeexplore.ieee.org/document/5958223
    type: paper
---

[[systems/distributed-systems/replication-and-consistency/primary-backup|Primary-backup]] replication survives the crash of either replica, but it depends on an unreplicated view server to say which replica is primary. [[systems/distributed-systems/consensus-and-commit/paxos-intro|Paxos]] with $k = 2f + 1$ replicas needs no such server and survives the crash of any $f$ of them, at a higher message cost per request. A single server survives no crash at all.

The two can be combined. A Paxos group decides only who the primary is, by granting it a lease, and the leaseholder serves requests without consulting the group. Paxos then runs once per lease grant or renewal, and the per-request cost is that of primary-backup.

## Message cost per request

A single server needs 2 messages per request, the request and the reply.

Primary-backup with one backup needs 4. The client sends to the primary, the primary forwards to the backup, the backup acknowledges, and the primary replies to the client. The system survives the crash of the primary or the backup. It then has no redundancy until an idle server becomes the new backup and receives the primary's state. The view server is not replicated, so its crash stops all reconfiguration.

In Multi-Paxos with a stable leader, each request runs only phase 2 (see [[systems/distributed-systems/consensus-and-commit/paxos-intro#From one value to a replicated log|replicated log]]). Suppose the leader also acts as the distinguished learner of [Paxos Made Simple](https://lamport.azurewebsites.net/pubs/paxos-simple.pdf) (section 2.3). It then sends an accept to each of the $k - 1$ other replicas, receives an accepted from each, and sends each the decision. With the client request and reply this gives $3(k-1) + 2$ messages. For $k = 3$ that is 8 messages and tolerates $f = 1$. For $k = 5$ it is 14 and tolerates $f = 2$.

An implementation can instead carry the decision on the next accept, as Raft carries its commit index in the next AppendEntries. That leaves $2(k-1) + 2$.

The message count overstates the latency difference, because the leader can reply once a majority, counting itself, has accepted. For $k = 3$ the client therefore waits four one-way delays (client to leader, leader to one acceptor and back, leader to client), as in primary-backup. The extra messages cost bandwidth and CPU at the leader, which sends or receives every one of them.

For $f = 1$, Paxos with $k = 3$ and primary-backup tolerate the same number of crashed servers. Any one of the three Paxos replicas can fail, the leader included, while the view server in primary-backup is a single point of failure.

## Paxos as a lease server

A **lease** ([Gray and Cheriton 1989](https://dl.acm.org/doi/10.1145/74850.74870)) is a time-limited grant of authority, here the right to act as primary. It is valid for a fixed term, for example a few seconds, and lapses unless renewed. [[systems/distributed-systems/foundations/failure-detectors-leases-leader-election#Leases|Safety]] requires a bound on the rate at which clocks drift apart, not synchronized clocks. The holder stops acting a margin $\epsilon$ before its own timer says the term is over. The grantor waits a margin past the term on its own timer before reassigning.

If a leaseholder crashes, the group waits for the lease to expire instead of agreeing that the holder has failed. Failover proceeds as follows.

1. The Paxos group grants the lease to a primary.
2. The primary serves requests and renews the lease before it expires, forwarding writes to its backup if it has one.
3. If no renewal arrives, the group waits out the term and grants a lease to the next primary.

```mermaid
sequenceDiagram
    participant C as Client
    participant P1 as Primary (leaseholder)
    participant PX as Paxos group
    participant P2 as Next primary

    PX->>P1: Grant lease (term + epsilon)
    C->>P1: Request
    P1-->>C: Reply (no Paxos messages)
    P1->>PX: Renew lease
    Note over P1: Primary crashes
    Note over PX: No renewal, wait out the lease term
    PX->>P2: Grant lease
    C->>P2: Request
    P2-->>C: Reply
```

This is primary-backup with the view server replaced by a Paxos group. With a 2 s renewal interval and a primary handling 1,000 requests per second, the group decides one value per 2,000 requests. A primary that crashes just after renewing, however, leaves the service without a primary for up to a full term plus $\epsilon$.

While the drift bound holds, at most one node holds the lease. The leaseholder can therefore serve reads from its own state and manage cache invalidation without consulting the group. If its state is a log on replicated storage, it needs no backup, since a fresh primary takes the next lease and replays the log. [[systems/distributed-systems/case-studies/bigtable|Bigtable]] tablet servers have no backups. Each writes its commit log to GFS, and when a server dies the master reassigns its tablets to servers that replay that log.

[Chubby](https://static.googleusercontent.com/media/research.google.com/en//archive/chubby-osdi06.pdf) uses the pattern both inside a cell and outside it. Inside a Chubby cell, typically five replicas, the replicas grant the master a master lease of a few seconds. Read requests "are satisfied by the master alone; this is safe provided the master lease has not expired." Outside the cell, GFS and Bigtable elect their masters by holding a Chubby lock, which lasts only as long as the holder's session lease.

ZooKeeper fills the same role in many open source systems. It replicates with Zab, a leader-based atomic broadcast protocol with majority quorums, rather than with Paxos.

> [!warning] Safety depends on the drift bound and on timely lease checks
> A leaseholder can still act as primary after the group has granted the lease to a successor. This happens if its clock runs slower than the bound allows, or if its process pauses (garbage collection, VM migration) between checking the lease and acting. Chubby mitigates this with *sequencers*. The lock holder passes a sequencer naming the lock and its generation to the servers it talks to, which "test whether the sequencer is still valid" before acting. This is the [[systems/distributed-systems/foundations/failure-detectors-leases-leader-election#Leases|fencing token]] construction.

## Related notes

- [[systems/distributed-systems/consensus-and-commit/paxos-intro|Paxos introduction]]
- [[systems/distributed-systems/consensus-and-commit/paxos-made-simple|Paxos Made Simple]]
- [[systems/distributed-systems/replication-and-consistency/primary-backup|Primary backup]]
- [[systems/distributed-systems/foundations/failure-detectors-leases-leader-election|Failure detectors, leases and leader election]]
- [[systems/distributed-systems/case-studies/bigtable|Bigtable]]
