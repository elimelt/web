---
title: Replication and Consistency
category: Distributed Systems
tags:
  - replication
  - consistency
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Notes on replicated data and what a client may read while the copies differ: only the newest value, an earlier value, or conflicting versions that have to be merged."
authors:
  - elimelt
  - claude-opus-5-5
---

These notes cover what a client may read while the copies of replicated data differ. Start with the note on [[systems/distributed-systems/replication-and-consistency/consistency|consistency models]], which defines linearizable, sequential and causal consistency on runs recorded from etcd, a replicated key-value store. The others are listed from the strictest guarantee to the weakest and can be read in any order.

## Only the newest value

Every read has to come from a copy that can't be out of date, or wait for one.

- [[systems/distributed-systems/replication-and-consistency/primary-backup|Primary-backup replication]]: when a backup may take over from the primary without losing a confirmed write. [[systems/distributed-systems/consensus-and-commit/index|Consensus]] makes that decision where it has to survive crashes.
- [[systems/distributed-systems/replication-and-consistency/distributed-cache-coherence|Distributed cache coherence]]: how a cache can return an old value without any failure, and the cost of recalling copies before a write. Untracked copies may return an earlier value until they expire.

## An earlier value

- [[systems/databases/distributed-data/ch5-replication|Leader and follower replication]]: stale reads from followers that lag behind the leader, how clients can still read their own writes, and which position a commit waits for.

<span id="two-values-at-once"></span>

## Conflicting values

If every copy accepts writes even while it is disconnected, the results have to be merged later.

- [[systems/distributed-systems/replication-and-consistency/disconnected-operation|Disconnected operation]]: what a laptop sends to the file server when it reconnects, and which changes conflict.
- [[systems/distributed-systems/replication-and-consistency/crdts|CRDTs]]: counters, sets and text whose copies converge in whatever order changes arrive, and the guarantees that no merge can provide.
- [[systems/distributed-systems/case-studies/dynamo-db|Dynamo]]: a store that accepts writes on both sides of a partition and returns conflicting versions to the application.
