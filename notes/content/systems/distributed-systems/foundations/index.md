---
title: Distributed Systems Foundations
category: Distributed Systems
tags:
  - clocks-and-ordering
  - fault-tolerance
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Notes on remote procedure calls, the order of events, clocks, consistent snapshots, mutual exclusion and failure detection in distributed systems, in a suggested reading order."
authors:
  - elimelt
  - claude-opus-5-5
---

The machines of a distributed system share neither memory nor a clock and can only exchange messages. These notes cover the problems that follow from this, with small programs and recorded runs as examples.

1. [[systems/distributed-systems/foundations/RPC|Remote procedure calls]]: stubs, why a timeout doesn't show whether the call was executed, retries with a request id, at-most-once and exactly-once semantics, idempotence, and the latency of a call. It needs none of the other notes.
2. [[systems/distributed-systems/foundations/ordering-events-in-distributed-systems|The ordering of events]]: the happened-before relation, logical clocks, state machine replication and the synchronization of physical clocks, from Lamport's 1978 paper.
3. [[systems/distributed-systems/foundations/clocks|Clocks and time stamps]]: NTP and its error, vector clocks, Lamport clocks, hybrid logical clocks and TrueTime (the clocks of Google's Spanner database), and which questions each stamp can answer.
4. [[systems/distributed-systems/foundations/consistent-global-state|Consistent global state]]: consistent cuts, conditions that possibly or definitely hold, the Chandy-Lamport snapshot algorithm, and barriers in the stream processor Apache Flink. It uses the happened-before relation from the second note.
5. [[systems/distributed-systems/foundations/mutual-exclusion|Mutual exclusion]]: quorums, deadlock between voters, and the algorithms of Maekawa, Lamport, and Ricart and Agrawala, compared by messages, delay and tolerated failures. It uses Lamport's logical clocks.
6. [[systems/distributed-systems/foundations/failure-detectors-leases-leader-election|Failure detectors, leases and leader election]]: heartbeat timeouts, the φ accrual detector (which reports a degree of suspicion), leases, fencing tokens, and how accurate a detector has to be for consensus. It can be read on its own, and helps with [[systems/distributed-systems/consensus-and-commit/raft|leader election in Raft]] or [[systems/distributed-systems/replication-and-consistency/primary-backup|failover to a backup]].
