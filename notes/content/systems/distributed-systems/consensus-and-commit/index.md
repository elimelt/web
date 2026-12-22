---
title: Consensus and Atomic Commit
category: Distributed Systems
tags:
  - distributed systems
  - consensus
  - paxos
  - two-phase commit
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: Notes on consensus with Paxos and Raft, the systems built on consensus, and atomic commitment with two-phase commit.
authors:
  - elimelt
  - claude-opus-5-5
---

Paxos, Raft and two-phase commit each bring several machines to a single decision, but they solve different problems. Consensus requires a set of processes, some of which may crash, to agree on a single value. Atomic commitment requires every participant in a distributed transaction to reach the same decision, commit or abort, and allows commit only if every participant voted to commit.

Paxos keeps 2f + 1 replicas in agreement despite the crash of any f of them. The FLP result shows why no such protocol can also guarantee termination in a fully asynchronous system. Raft solves the same problem with a strong leader and randomized election timeouts, and etcd implements it. Two-phase commit solves atomic commitment but can block when the coordinator fails. The non-blocking variant runs the coordinator and each participant as a Paxos group, which limits blocking to leader failover or the loss of a group's majority.

[[systems/distributed-systems/consensus-and-commit/paxos-intro|Paxos introduction]] derives single-decree Paxos and checks a small instance exhaustively, and [[systems/distributed-systems/consensus-and-commit/paxos-made-simple|Paxos Made Simple]] follows Lamport's own derivation. [[systems/distributed-systems/consensus-and-commit/paxos-architecture|Distributed architectures with Paxos]] and [[systems/distributed-systems/consensus-and-commit/managing-critical-state|managing critical state]] place Paxos inside systems, the second with measurements of etcd. [[systems/distributed-systems/consensus-and-commit/two-phase-commit|Two-phase commit]] can be read without Paxos, but its non-blocking variant builds on it.

## Paxos

- [[systems/distributed-systems/consensus-and-commit/paxos-intro|Paxos Introduction]]: the consensus problem and the FLP result, the prepare and accept phases, why proposing the highest-numbered reported value preserves agreement, duelling proposers, and the step to a replicated log, with a simulation.
- [[systems/distributed-systems/consensus-and-commit/paxos-made-simple|Paxos Made Simple]]: the protocol derived from its safety requirements, learners, progress, and the state machine built from many instances.

## Raft

- [[systems/distributed-systems/consensus-and-commit/raft|Raft]]: leader election, log replication and the commit rule, membership changes, Pre-Vote and CheckQuorum, and failover times measured on etcd's raft library, with a step-through simulation.

## Consensus in systems

- [[systems/distributed-systems/consensus-and-commit/paxos-architecture|Distributed Architectures with Paxos]]: message cost and fault tolerance of a single server, primary-backup and Multi-Paxos, and a Paxos group used as a lease server.
- [[systems/distributed-systems/consensus-and-commit/managing-critical-state|Managing Critical State]]: chapter 23 of the Google SRE book, covering CAP, ad hoc leader election, Multi-Paxos, system patterns built on consensus, and etcd latency set by the round-trip time to the nearest quorum.

## Atomic commit

- [[systems/distributed-systems/consensus-and-commit/two-phase-commit|Two Phase Commit]]: the log records each node forces and when, the conditions under which the protocol blocks, an interactive simulator, and the measured latency of forced writes and messages.
- [[systems/distributed-systems/consensus-and-commit/non-blocking-two-phase-commit|Non-Blocking Two Phase Commit]]: two-phase commit over Paxos groups, multi-key transactions in a sharded key-value store, and Spanner's use of the design.
