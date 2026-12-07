---
title: Replication and Consistency
category: Distributed Systems
tags:
  - distributed systems
  - replication
  - consistency
  - crdts
date: 2026-12-06
updated: 2026-12-07
status: evergreen
description: "Index of the notes on replicating state and the consistency models that say what replicas may return: primary-backup, consistency models, CRDTs, disconnected operation and cache coherence."
---

Replication keeps copies of state on several machines for availability and lower latency, and a consistency model specifies which values a read may return while those copies are being updated. Strong models such as linearizability make the copies behave as a single copy, which requires coordination on writes and limits availability during a partition. Weak models let replicas diverge for a time and specify how they converge afterward.

[[systems/distributed-systems/replication-and-consistency/consistency|Consistency models]] defines the models that the other notes refer to. [[systems/distributed-systems/replication-and-consistency/primary-backup|Primary-backup]] and [[systems/distributed-systems/replication-and-consistency/distributed-cache-coherence|distributed cache coherence]] provide strong consistency, through a single primary or through leases. [[systems/distributed-systems/replication-and-consistency/crdts|CRDTs]] and [[systems/distributed-systems/replication-and-consistency/disconnected-operation|disconnected operation]] accept writes without coordination and merge divergent copies. The consistency and CRDT notes include measurements; the other three are explanations.

## Models

- [[systems/distributed-systems/replication-and-consistency/consistency|Distributed Systems Consistency Models]]: linearizability, sequential consistency, causal memory, PRAM, session guarantees, serializability and Lamport's registers, a checker for each model, the availability and latency results that bound them, and etcd reads classified by the checkers.

## Strong replication

- [[systems/distributed-systems/replication-and-consistency/primary-backup|Primary Backup]]: state machine replication, the view service that designates the primary, failure handling, and split brain.
- [[systems/distributed-systems/replication-and-consistency/distributed-cache-coherence|Distributed Cache Coherence]]: linearizable caching with leases, its scaling limits, and the weaker guarantees NFS and DNS give for cached data.

## Convergent replication

- [[systems/distributed-systems/replication-and-consistency/crdts|CRDTs and Conflict-Free Replication]]: strong eventual consistency, state- and operation-based constructions, counters, registers and sets, interleaving anomalies in collaborative text, metadata overhead measured on real editing traces, and the limits of CRDTs.
- [[systems/distributed-systems/replication-and-consistency/disconnected-operation|Disconnected Operation]]: Coda, Git and offline-capable web apps, and how divergent copies are detected and merged on reconnection.

## Related sections

- [[systems/distributed-systems/consensus-and-commit/index|Consensus and atomic commit]] for replication with no single primary
- [[systems/distributed-systems/case-studies/dynamo-db|Dynamo]] for quorum replication in production
