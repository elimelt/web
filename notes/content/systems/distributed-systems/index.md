---
title: Distributed Systems
category: Distributed Systems
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: "Notes on distributed systems in five groups, with a suggested reading order: foundations, replication and consistency, consensus and atomic commit, scaling, and case studies of storage systems."
---

In a distributed system, machines communicate only by messages. Messages may be delayed or lost, any machine may stop, and what one machine learns about another may already be out of date. These notes cover the guarantees that such a group of machines can still provide.

Start with [[systems/distributed-systems/foundations/RPC|remote procedure calls]]. A caller that gets no reply can't tell whether the work was done, and many of the other notes deal with the same uncertainty.

- [[systems/distributed-systems/foundations/index|Foundations]]: remote calls, the order of events, and failure detection. The other groups use these.
- [[systems/distributed-systems/replication-and-consistency/index|Replication and consistency]]: what a reader may see while copies differ. Some systems wait for the newest value, and others may return an older one, or two versions at once.
- [[systems/distributed-systems/consensus-and-commit/index|Consensus and atomic commit]]: how a group reaches one decision, such as who replaces a failed leader. Read it after replication.
- [[systems/distributed-systems/scaling/index|Scaling]]: dividing requests, reads and data among more machines, and what has to move when a server is added.
- [[systems/distributed-systems/case-studies/index|Case studies]]: which guarantees the storage systems of Google and Amazon leave out, and why. They use ideas from all the other groups.

[[systems/distributed-systems/consensus-and-commit/raft|Raft]] shows how several servers keep one log, and does not require Paxos. [[systems/distributed-systems/replication-and-consistency/consistency|The consistency models]] say which results a replicated store may return.

Transactions, indexes and crash recovery on one machine are under [[systems/databases/index|databases]]. [[ml/training-systems/index|Training one model on many GPUs]] has its own section.
