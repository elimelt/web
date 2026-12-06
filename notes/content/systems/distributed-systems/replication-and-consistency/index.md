---
title: Replication and Consistency
category: Distributed Systems
tags:
  - distributed systems
  - replication
  - consistency
  - crdts
date: 2026-12-06
status: evergreen
description: "Index of the notes on replicating state and the consistency models that say what replicas may return: primary-backup, consistency models, CRDTs, disconnected operation and cache coherence."
---

Replication keeps copies of data on several machines for availability and speed, and a consistency model states which results reads may return while those copies disagree. These notes range from strong designs, such as primary-backup and linearizable caching with leases, to weak ones, such as conflict-free replicated data types and systems that accept writes while disconnected.

## Reading order

1. [[systems/distributed-systems/replication-and-consistency/primary-backup|Primary Backup]]
2. [[systems/distributed-systems/replication-and-consistency/consistency|Distributed Systems Consistency Models]]
3. [[systems/distributed-systems/replication-and-consistency/distributed-cache-coherence|Distributed Cache Coherence]]
4. [[systems/distributed-systems/replication-and-consistency/crdts|CRDTs and Conflict-Free Replication]]
5. [[systems/distributed-systems/replication-and-consistency/disconnected-operation|Disconnected Operation]]
