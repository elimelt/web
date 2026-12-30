---
title: Distributed Systems Foundations
category: Distributed Systems
tags:
  - clocks-and-ordering
  - fault-tolerance
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Five questions a machine has about the others when it can only send messages: whether the work was done, what came first, how things stood, whose turn it is, and who is still running."
authors:
  - elimelt
  - claude-opus-5-5
---

You can't look at another machine. You can only send it a message and make something of the answer, or of the silence. These notes take five things you would want to know, and work out how much of each can be known.

**Did it do what I asked?** After a timeout, there is no telling. [[systems/distributed-systems/foundations/RPC|A payment sent twice]] shows what the server has to write down, and when, so that asking again is safe. Start here: it needs none of the others.

**Which came first?** Read [[systems/distributed-systems/foundations/ordering-events-in-distributed-systems|Lamport's paper of 1978]] for what messages alone can settle, and why some pairs of events have no order at all. Then you can [[systems/distributed-systems/foundations/clocks|choose a time stamp]] by what you will want to ask of it later.

**How did things stand at one moment?** No two machines answer at the same instant, so a total can count the same money twice. [[systems/distributed-systems/foundations/consistent-global-state|Cutting through a recorded run]] teaches you to tell a sound total from a bad one, and to collect one while the system keeps running. It uses the order from Lamport's paper.

**Whose turn is it?** Machines can [[systems/distributed-systems/foundations/mutual-exclusion|share a file by asking one another]]. You work out how few each has to ask, and what a short list costs in waiting and in failures. This uses the numbers from Lamport's paper.

**Is it still running?** [[systems/distributed-systems/foundations/failure-detectors-leases-leader-election|A recording of heartbeats]] lets you set a timeout and count its false alarms, then make a wrong guess harmless. It can be read by itself, and is worth reading before [[systems/distributed-systems/consensus-and-commit/raft|electing a leader]] or [[systems/distributed-systems/replication-and-consistency/primary-backup|promoting a backup]].
