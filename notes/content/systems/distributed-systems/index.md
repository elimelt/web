---
title: Distributed Systems
category: Distributed Systems
tags:
  - distributed systems
  - replication
  - consensus
  - sharding
date: 2026-07-31
updated: 2026-12-06
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Overview of the distributed systems notes, from ordering and consistency to replication, consensus, and scalable services.
sources:
  - title: "Large Scale Distributed Deep Networks"
    url: https://papers.neurips.cc/paper/4687-large-scale-distributed-deep-networks.pdf
    type: paper
---

A distributed system is a set of machines that communicate over a network and coordinate to provide a service, with no machine able to observe the whole system at once. The central question in its design is how to maintain useful global behavior under that limitation. A suggested reading order begins with [[systems/distributed-systems/foundations/clocks|clocks]], then [[systems/distributed-systems/foundations/ordering-events-in-distributed-systems|event ordering]], then [[systems/distributed-systems/replication-and-consistency/consistency|consistency]], which together supply the vocabulary of the replication and consensus notes.

Later topics include system-building patterns such as [[systems/distributed-systems/replication-and-consistency/primary-backup|primary backup]], [[systems/distributed-systems/scaling/sharding|sharding]], and [[systems/distributed-systems/scaling/load-balancing|load balancing]], plus consensus notes such as [[systems/distributed-systems/consensus-and-commit/paxos-intro|Paxos introduction]] and [[systems/distributed-systems/consensus-and-commit/paxos-made-simple|Paxos Made Simple]].

## Sections

- [[systems/distributed-systems/foundations/index|Foundations]]: RPC, clocks and event ordering, global snapshots, mutual exclusion, and failure detection
- [[systems/distributed-systems/consensus-and-commit/index|Consensus and atomic commit]]: Paxos, systems built on it, and two-phase commit
- [[systems/distributed-systems/replication-and-consistency/index|Replication and consistency]]: primary-backup, consistency models, CRDTs, disconnected operation, and cache coherence
- [[systems/distributed-systems/scaling/index|Scaling services]]: load balancing, sharding, and web service architectures
- [[systems/distributed-systems/case-studies/index|Case studies]]: the Google File System, Bigtable, and Dynamo
- Related: [[ml/training-systems/index|ML training systems]], [[systems/databases/index|databases]]
