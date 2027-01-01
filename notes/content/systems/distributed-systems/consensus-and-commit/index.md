---
title: Consensus and Atomic Commit
category: Distributed Systems
tags:
  - consensus
  - transactions
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Notes on consensus (Paxos, Raft, replica placement and leases) and on atomic commit (two-phase commit, three-phase commit and Paxos Commit)."
authors:
  - elimelt
  - claude-opus-5-5
---

These notes cover two kinds of agreement between machines that may crash and whose messages may be lost. In consensus, a group chooses one of several proposed values, and a majority is enough to decide. In atomic commit, every participant has to agree before a transaction commits.

<span id="one-of-several-values-and-a-few-may-be-missing"></span>

## Consensus

- [[systems/distributed-systems/consensus-and-commit/paxos-intro|Paxos Introduction]]: ballots, promises and majorities, why two values are never both chosen, why termination can't be guaranteed, and Multi-Paxos for a log. Start here for Paxos.
- [[systems/distributed-systems/consensus-and-commit/paxos-made-simple|Paxos Made Simple]]: Lamport's derivation of the rules from the requirement that one value is chosen, and the shortest runs that break weaker rules.
- [[systems/distributed-systems/consensus-and-commit/raft|Raft]]: agreement on a log, with leader election, the commit rule, membership changes and Pre-Vote. It doesn't require Paxos.
- [[systems/distributed-systems/consensus-and-commit/managing-critical-state|Managing Critical State]]: write latency from the round-trip times between regions, leader placement, read options, and the CAP theorem.
- [[systems/distributed-systems/consensus-and-commit/paxos-architecture|Paxos Replication and Primary Leases]]: a vote on every write compared with a lease for one primary, in copies, messages and recovery time. It assumes Paxos.

A group can't distinguish a crashed member from a slow one. To make progress, these protocols rely on [[systems/distributed-systems/foundations/failure-detectors-leases-leader-election|timeouts, which can be wrong]].

<span id="commit-or-abort-and-everybody-has-a-veto"></span>

## Atomic commit

- [[systems/distributed-systems/consensus-and-commit/two-phase-commit|Two-Phase Commit]]: recovery after a crash at each step, run on two PostgreSQL servers, participants in doubt, and which log writes have to be forced to disk.
- [[systems/distributed-systems/consensus-and-commit/three-phase-commit|Three-Phase Commit and Paxos Commit]]: why participants block when the coordinator fails, three-phase commit under a network partition, and Paxos Commit. Read it after two-phase commit and the first Paxos note.
