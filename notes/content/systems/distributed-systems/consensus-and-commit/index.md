---
title: Consensus and Atomic Commit
category: Distributed Systems
tags:
  - distributed systems
  - consensus
  - paxos
  - two-phase commit
date: 2026-12-06
status: evergreen
description: Index of the notes on consensus with Paxos, systems built on it, and atomic commitment with two-phase commit.
---

Consensus is the problem of getting a group of processes to agree on one value despite failures, and atomic commitment is the problem of getting every participant in a transaction to commit or every one to abort. These notes cover single-decree and Multi-Paxos, Raft, architectures built on Paxos, the Google SRE view of consensus in production, two-phase commit and a variant that does not block when the coordinator fails.

## Reading order

1. [[systems/distributed-systems/consensus-and-commit/paxos-intro|Paxos Introduction]]
2. [[systems/distributed-systems/consensus-and-commit/paxos-made-simple|Paxos Made Simple]]
3. [[systems/distributed-systems/consensus-and-commit/raft|Raft]]
4. [[systems/distributed-systems/consensus-and-commit/paxos-architecture|Distributed Architectures with Paxos]]
5. [[systems/distributed-systems/consensus-and-commit/managing-critical-state|Managing Critical State]]
6. [[systems/distributed-systems/consensus-and-commit/two-phase-commit|Two Phase Commit]]
7. [[systems/distributed-systems/consensus-and-commit/non-blocking-two-phase-commit|Non-Blocking Two Phase Commit]]
