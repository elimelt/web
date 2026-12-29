---
title: Consensus and Atomic Commit
category: Distributed Systems
tags:
  - consensus
  - transactions
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Two kinds of agreement between machines that may crash: one value out of several, which a majority can settle, and a commit that every database has to say yes to."
authors:
  - elimelt
  - claude-opus-5-5
---

Several machines have to end up with the same decision, though some may crash and messages may get lost. Which of them can be missing depends on what is being decided.

## One of several values, and a few may be missing

Any of the proposed values will do, so a majority can choose one without waiting for the rest.

- Start by [[systems/distributed-systems/consensus-and-commit/paxos-intro|playing Paxos by hand]]. Afterwards you can say what a new proposer has to offer, and why two values can't both win.
- [[systems/distributed-systems/consensus-and-commit/paxos-made-simple|Lamport's own derivation]] is for when you know the rules and wonder whether they could be looser.
- [[systems/distributed-systems/consensus-and-commit/raft|Raft]] agrees on a whole log and doesn't require Paxos. You learn to look at the logs of five servers and say which entries can still be lost.
- [[systems/distributed-systems/consensus-and-commit/managing-critical-state|Placing the replicas]] comes from a chapter of Google's SRE book. Given the distances between regions, you can predict what a write has to wait for.
- [[systems/distributed-systems/consensus-and-commit/paxos-architecture|Asking the group less often]] helps you decide whether every request needs a vote, or only the choice of who may act. It assumes Paxos.

A group can't tell a crashed member from a slow one, which is why all of these need [[systems/distributed-systems/foundations/failure-detectors-leases-leader-election|timeouts that are allowed to be wrong]].

## Commit or abort, and everybody has a veto

A transaction over several databases may commit only if each of them agrees, so one missing answer can hold up all the others.

- [[systems/distributed-systems/consensus-and-commit/two-phase-commit|Two-phase commit]] settles, for each point at which a machine can crash, who may decide alone and who has to wait with its rows locked. It needs nothing from the first half.
- [[systems/distributed-systems/consensus-and-commit/non-blocking-two-phase-commit|What the survivors may conclude]] looks for a way out of that wait, and shows how far a majority can shorten it. Read it after two-phase commit and the first Paxos note.
