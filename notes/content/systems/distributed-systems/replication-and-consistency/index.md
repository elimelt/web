---
title: Replication and Consistency
category: Distributed Systems
tags:
  - distributed systems
  - replication
  - consistency
  - crdts
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Index of the notes on replicating state and on the consistency models that say what replicas may return, covering primary-backup, consistency models, CRDTs, disconnected operation and cache coherence."
authors:
  - elimelt
  - claude-opus-5-5
---

Copies of the same state on several machines give availability and lower latency. While the copies are being updated, which value may a read return? A consistency model answers that.

Strong models such as linearizability make the copies behave as a single copy. That requires coordination on writes and limits availability during a partition. Weak models let replicas diverge for a time and specify how they converge afterward.

The models themselves are defined in [[systems/distributed-systems/replication-and-consistency/consistency|consistency models]]. [[systems/distributed-systems/replication-and-consistency/primary-backup|Primary-backup]] and [[systems/distributed-systems/replication-and-consistency/distributed-cache-coherence|distributed cache coherence]] provide strong consistency, through a single primary or through leases. [[systems/distributed-systems/replication-and-consistency/crdts|CRDTs]] and [[systems/distributed-systems/replication-and-consistency/disconnected-operation|disconnected operation]] accept writes without coordination and merge divergent copies. Each of them reports measurements.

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
