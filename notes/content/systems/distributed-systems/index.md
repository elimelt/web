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

A machine in a distributed system knows about the others only what messages have told it, and a message describes a moment that has already passed. What can a group of such machines still promise, when any of them may stop and any message may get lost?

If the subject is new to you, begin with [[systems/distributed-systems/foundations/RPC|one call to one other machine]]. It assumes nothing, and the doubt it leaves, whether the work was done, comes back in every group below.

- [[systems/distributed-systems/foundations/index|What can one machine find out about another?]] Whether it did its work, which of two events came first, whether it is still running. The other four groups draw on these answers.
- [[systems/distributed-systems/replication-and-consistency/index|What may a reader see while copies differ?]] Here you choose between waiting for the newest value and putting up with an older one, or with two at once.
- [[systems/distributed-systems/consensus-and-commit/index|How does a group reach one decision?]] Choosing who takes over from a dead leader is such a decision, so this follows well on the copies.
- [[systems/distributed-systems/scaling/index|How do more machines get more done?]] How to divide the requests, the reads and the data, and what has to move when a server is added.
- [[systems/distributed-systems/case-studies/index|What did real systems give up?]] Google's and Amazon's storage, looser in places than you might expect. Read these last.

Two notes answer questions that people often arrive with. [[systems/distributed-systems/consensus-and-commit/raft|Raft]] keeps the same log on several servers and can be read without knowing Paxos. [[systems/distributed-systems/replication-and-consistency/consistency|The consistency models]] help you put a name to what a store got wrong.

Transactions, indexes and crash recovery on one machine belong to [[systems/databases/index|databases]]. Spreading the training of one model over many GPUs has [[ml/training-systems/index|a section of its own]], where the cost to watch is how much has to be sent.
