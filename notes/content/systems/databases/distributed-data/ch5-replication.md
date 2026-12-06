---
title: Replication Strategies in Distributed Data Systems
aliases:
  - designing-data-intensive-applications/part-2-distributed-data/ch5-replication
category: Database Systems
tags:
  - data-replication
  - leader-follower-model
  - synchronous-vs-asynchronous
  - failover
  - replication-logs
date: 2023-12-26
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Leader-based replication as treated in chapter 5 of Designing Data-Intensive Applications, covering synchronous and asynchronous propagation, replication lag, failover, and the main implementations of the replication log.
sources:
  - title: Designing Data-Intensive Applications, Martin Kleppmann
    url: https://dataintensive.net/
    type: book
  - title: "Chain Replication for Supporting High Throughput and Availability (van Renesse and Schneider, OSDI 2004)"
    url: https://www.cs.cornell.edu/home/rvr/papers/OSDI04.pdf
    type: paper
  - title: PostgreSQL documentation, Log-Shipping Standby Servers
    url: https://www.postgresql.org/docs/18/warm-standby.html
    type: docs
  - title: MySQL 8.0 Reference Manual, Binary Logging Options and Variables
    url: https://dev.mysql.com/doc/refman/8.0/en/replication-options-binary-log.html
    type: docs
---

Replication maintains a copy of the same data on several machines connected by a network. Chapter 5 of [Designing Data-Intensive Applications](https://dataintensive.net/) (first edition) by Martin Kleppmann divides replicated systems into three families: single-leader, multi-leader and leaderless ([[systems/distributed-systems/case-studies/dynamo-db|Dynamo]] is the leaderless example). Single-leader replication, in which one node accepts all writes, is the most common of the three, and its main questions are whether to propagate writes synchronously, what replication lag does to readers, how to fail over, and how to encode the replication log.

## Why replicate

Replication serves three purposes:

- **High availability.** If one machine goes down, the data can still be served from others.
- **Latency.** Replicas in different locations let users read from the machine closest to them.
- **Read scalability.** Splitting read load across machines raises the read throughput the system can handle.

In each of the three families the principal difficulty is keeping the replicas consistent with one another when the data changes.

## Leaders and followers

Leader-based replication (historically called master-slave, also active/passive) designates one node as the leader and the rest as followers. The leader handles all writes and propagates the changes to the followers, which serve reads. If the leader fails, a follower is promoted.

```mermaid
flowchart TD
    C1[Client] -->|writes| L[Leader]
    L -->|replication log| F1[Follower 1]
    L -->|replication log| F2[Follower 2]
    C1 -->|reads| L
    C2[Client] -->|reads| F1
    C3[Client] -->|reads| F2
```

PostgreSQL, MySQL and MongoDB use this configuration, as do the message brokers Kafka and RabbitMQ.

## Synchronous versus asynchronous replication

With **synchronous replication**, the leader waits for the follower's acknowledgment before confirming the write to the client, so the follower is guaranteed to have an up-to-date copy. The cost is reduced availability. If the follower is slow or unavailable, the leader cannot confirm the write, and writes block. Making every follower synchronous is impractical, since an outage of any one of them would stop all writes.

In practice, enabling synchronous replication in a database usually means **semi-synchronous replication**, in which one follower is synchronous and the others are asynchronous. If the synchronous follower becomes unavailable, an asynchronous one is made synchronous. This guarantees at least two up-to-date copies of the data (the leader and the synchronous follower) without allowing a single unavailable follower to block writes indefinitely.

Leader-based replication is often configured as fully **asynchronous**, so that the leader confirms writes without waiting for any follower. The leader keeps accepting writes when followers are unavailable, but followers can fall arbitrarily far behind, a delay called **replication lag**. Durability is also weaker. A confirmed write exists on one machine until a follower receives it, so if the leader fails and an out-of-date follower is promoted, writes that were confirmed but never replicated are lost.

### Chain replication

[Chain replication](https://www.cs.cornell.edu/home/rvr/papers/OSDI04.pdf) is a variant of synchronous replication in which nodes form a chain. Writes enter at the head and pass node to node down the chain, and the tail sends the reply once it has applied the write, so every acknowledged write exists on all replicas. Reads are served by the tail alone, which holds only writes that every replica has, so reads are strongly consistent. A separate master service detects failed nodes and splices them out of the chain.

```mermaid
flowchart LR
    C[Client] -->|write| H[Head]
    H --> M[Middle]
    M --> T[Tail]
    T -->|ack| C
```

## Problems with replication lag

Lag is often a fraction of a second but can grow to minutes near capacity or during a network problem. A client that writes to the leader and then reads from a lagging follower can fail to see its own write:

```mermaid
sequenceDiagram
    participant U as Client
    participant L as Leader
    participant F as Follower

    U->>L: write x = 1
    L-->>U: ok (no wait for follower)
    U->>F: read x
    F-->>U: x = 0 (stale)
    L->>F: replicate x = 1
    Note over F: follower catches up too late
```

Kleppmann names three guarantees that rule out the common anomalies:

- **Read-after-write consistency** (read your writes): a user always sees their own writes, for example because the client remembers the log position of its last write and skips followers that have not reached it.
- **Monotonic reads**: a user never sees data move backward in time, as happens when successive reads go to followers with different lag. Routing each user to one replica suffices.
- **Consistent prefix reads**: writes are seen in the order they happened, an issue chiefly in partitioned databases.

The first two are among the session guarantees described in [[systems/distributed-systems/replication-and-consistency/consistency#Session guarantees|consistency models]].

## Setting up new followers

Copying the data files directly would capture different parts of the data at different points in time, since writes continue during the copy. A new follower is instead set up in four steps:

1. Take a consistent snapshot of the leader's database, ideally without locking writes.
2. Copy the snapshot to the new follower node.
3. The follower connects to the leader and requests all writes since the snapshot, identified by a position in the replication log (the log sequence number in Postgres, the binlog coordinates in MySQL).
4. The follower processes the backlog until it catches up.

## Handling node outages

The objective is for the system to keep operating when individual nodes fail, so that a node can be rebooted without disruption.

### Follower failure: catch-up recovery

Each follower keeps a log of the changes it has received. A recovering follower finds in that log the last transaction it processed, then requests from the leader every change after that point.

### Leader failure: failover

Leader failure is handled by failover, which consists of three steps:

1. Determine that the leader failed. Most systems use a timeout. Nodes exchange messages periodically, and a node that does not respond within some period (Kleppmann's example is 30 seconds) is presumed dead.
2. Choose a new leader, through an election by a majority of the remaining replicas or by a previously elected controller node. The replica with the most up-to-date data is the preferred candidate, since promoting it loses the fewest writes. Getting all nodes to agree on the new leader is a consensus problem.
3. Reconfigure the system so clients write to the new leader and followers replicate from it.

Failover is subject to several failure modes:

- With asynchronous replication, the new leader may lack writes the old leader confirmed. These are usually discarded, which violates clients' expectation of durability and is worse when another store refers to the data. In a [2012 GitHub incident](https://github.blog/news-insights/the-library/github-availability-this-week/), ids generated by an out-of-date MySQL leader no longer matched references in Redis, briefly exposing 16 private repositories to non-collaborators.
- Two nodes can both act as leader, a condition called **split brain**, for example when an old leader returns after failover. If both accept writes, the divergent histories can be difficult or impossible to reconcile. Some systems detect two leaders and shut one down, and a poorly designed mechanism can shut down both. A [[systems/distributed-systems/foundations/failure-detectors-leases-leader-election|fencing token]] checked by the storage rejects writes from a deposed leader.
- The failure-detection timeout is a trade-off. A short timeout causes unnecessary failovers during load spikes or network glitches, and a long one prolongs the outage before recovery begins.

Because of these failure modes, some operations teams perform failover manually even when the software supports automatic failover.

## Implementation of replication logs

### Statement-based replication

The leader logs every write request (each SQL statement, in a relational database) and ships the log to followers, which parse and execute each statement as if a client had issued it. The approach has three problems:

- Nondeterministic functions like `NOW()` and `RAND()` produce different values on each replica.
- Statements that use an auto-incrementing column or depend on existing data (`UPDATE ... WHERE ...`) must execute in exactly the same order on every replica, which constrains concurrent transactions.
- Side effects such as triggers and stored procedures may differ per replica unless they are deterministic.

Workarounds exist, such as logging nondeterministic calls as literal values, but other methods are now preferred. MySQL replicated statements before version 5.1. MySQL 8.0 logs rows by default, its `MIXED` format [switches to row-based logging](https://dev.mysql.com/doc/refman/8.0/en/binary-log-mixed.html) for unsafe statements such as those calling `UUID()`, and `binlog_format` has been [deprecated since 8.0.34](https://dev.mysql.com/doc/refman/8.0/en/replication-options-binary-log.html).

### Write-ahead log (WAL) shipping

The storage engine already appends every write to a WAL. The leader ships that same byte sequence to followers, which apply it to build identical data structures. Postgres and Oracle use this approach. The disadvantage is that replication becomes coupled to the storage engine. The WAL records which bytes changed in which disk blocks, so leader and followers must share a storage format; PostgreSQL [does not support](https://www.postgresql.org/docs/18/warm-standby.html) log shipping between major releases. A zero-downtime upgrade (upgrade the followers, fail over, then upgrade the old leader) works only when the newer version can apply the older version's log, which PostgreSQL expects across minor releases.

### Logical (row-based) log replication

Logical log replication uses different formats for the storage engine's physical log and for the replication log. A logical log for a relational database is a sequence of records describing row-level changes:

- An inserted row logs all its column values.
- A deleted row logs enough to identify it, typically the primary key, or the old values of all columns if the table has no primary key.
- An updated row logs its identity plus the new values of the changed columns (or of all columns).

A multi-row transaction logs one record per row plus a commit record; the MySQL binlog uses this approach in row-based mode. Logical logs decouple replication from storage engine internals, which allows leader and followers to run different versions and lets external systems consume the change stream, feeding data into a data warehouse, a search index or a cache. Consuming a database's logical log this way is called change data capture.

## Sources

- [Designing Data-Intensive Applications](https://dataintensive.net/), Martin Kleppmann, chapter 5 (first edition)
- [Chain Replication for Supporting High Throughput and Availability](https://www.cs.cornell.edu/home/rvr/papers/OSDI04.pdf), van Renesse and Schneider, OSDI 2004
- [Log-Shipping Standby Servers](https://www.postgresql.org/docs/18/warm-standby.html), PostgreSQL 18 documentation
- [Binary Logging Options and Variables](https://dev.mysql.com/doc/refman/8.0/en/replication-options-binary-log.html), MySQL 8.0 Reference Manual
- [GitHub availability this week](https://github.blog/news-insights/the-library/github-availability-this-week/), Jesse Newland, September 2012

## Related notes

- [[systems/distributed-systems/replication-and-consistency/consistency|consistency]]
- [[systems/distributed-systems/replication-and-consistency/primary-backup|primary-backup replication]]
- [[systems/distributed-systems/foundations/failure-detectors-leases-leader-election|failure detectors, leases and leader election]]
- [[systems/databases/foundations/ch4-encoding-and-evolution|encoding and evolution]]
