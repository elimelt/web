---
title: Distributed Systems
category: Distributed Systems
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: "What several machines can still promise together when any of them may stop and any message may be late or lost, in five groups of notes and the order to read them in."
---

A machine knows about the others only what messages have told it, and a message describes a moment that has already passed. What can a group of such machines still promise, when any of them may stop and any message may get lost?

If the subject is new to you, begin with [[systems/distributed-systems/foundations/RPC|one call to one other machine]]. It needs no other note, and the doubt it leaves, whether the work was done, comes back in many of the others.

- [[systems/distributed-systems/foundations/index|What can one machine find out about another?]] It can't always know whether a job was done, which of two events came first, or who is still running. The other groups draw on this one.
- [[systems/distributed-systems/replication-and-consistency/index|What may a reader see while copies differ?]] Here you choose between waiting for the newest value and putting up with an older one, or with two at once.
- [[systems/distributed-systems/consensus-and-commit/index|How does a group reach one decision?]] Choosing who takes over from a dead leader is such a decision, so this follows well on the copies.
- [[systems/distributed-systems/scaling/index|How do more machines get more done?]] These notes divide the requests, the reads and the data, and count what has to move when a server is added.
- [[systems/distributed-systems/case-studies/index|What did real systems give up?]] Google's and Amazon's storage promises less than you might expect, and each paper says why. Read these last, because they use ideas from the other groups.

To see how several servers keep one log, go straight to [[systems/distributed-systems/consensus-and-commit/raft|Raft]], which doesn't require Paxos. If a store gave you an odd answer, [[systems/distributed-systems/replication-and-consistency/consistency|the consistency models]] name the promise that would have ruled it out.

Transactions, indexes and crash recovery on one machine belong to [[systems/databases/index|databases]]. [[ml/training-systems/index|Spreading the training of one model over many GPUs]] has a section of its own.
