---
title: Distributed Systems Foundations
category: Distributed Systems
tags:
  - distributed systems
  - clocks
  - ordering
  - failure detection
  - rpc
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Index of the foundational distributed systems notes, on remote procedure call, clocks and event ordering, global snapshots, mutual exclusion, and failure detection."
authors:
  - elimelt
  - claude-opus-5-5
---

Processes in a distributed system share no memory or clock. They communicate only by messages that may be delayed or lost, and they run on machines that may crash.

A [[systems/distributed-systems/foundations/RPC|remote procedure call]] can lose its request or its reply, or reach a server that then crashes, and its call semantics state what the caller can still rely on. [[systems/distributed-systems/foundations/ordering-events-in-distributed-systems|Lamport's 1978 paper]] defines happened-before and logical clocks, and [[systems/distributed-systems/foundations/clocks|clocks]] extends them to vector, hybrid logical and TrueTime clocks; the two are best read together. Global snapshots and mutual exclusion build on that ordering. [[systems/distributed-systems/foundations/failure-detectors-leases-leader-election|Failure detectors]] supplies the leases and leader election that [[systems/distributed-systems/consensus-and-commit/index|consensus]] and [[systems/distributed-systems/replication-and-consistency/primary-backup|primary-backup]] depend on. Each of these notes includes measurements.

## Communication

- [[systems/distributed-systems/foundations/RPC|Remote Procedure Call (RPC)]]: how a remote call differs from a local one, its cost over loopback UDP, TCP, HTTP/JSON and gRPC, at-least-once, at-most-once and exactly-once semantics measured under message loss and server crashes, idempotence, and the two generals problem.

## Time and order

- [[systems/distributed-systems/foundations/ordering-events-in-distributed-systems|Time, Clocks, and the Ordering of Events in a Distributed System]]: the happened-before relation, logical clocks and the total order they induce, the mutual exclusion algorithm built on it, and bounds on physical clock synchronization.
- [[systems/distributed-systems/foundations/clocks|Clocks]]: clock drift and synchronization accuracy, why physical timestamps cannot order events, and Lamport, vector, hybrid logical and TrueTime clocks, with an interactive space-time diagram.

## Global state and coordination

- [[systems/distributed-systems/foundations/consistent-global-state|Consistent Global State in Distributed Systems]]: consistent cuts and the vector-clock test, the lattice of global states with the Possibly and Definitely modalities, the Chandy-Lamport algorithm and its descendants, and measured snapshots over TCP.
- [[systems/distributed-systems/foundations/mutual-exclusion|Distributed Mutual Exclusion]]: algorithms from Lamport's timestamped queue to Maekawa's quorums, and the leases and fencing tokens that lock services rely on.

## Failure

- [[systems/distributed-systems/foundations/failure-detectors-leases-leader-election|Failure Detectors, Leases, and Leader Election]]: the Chandra-Toueg hierarchy, heartbeat detector metrics, the phi accrual detector replayed on heartbeats recorded from a JVM under garbage-collection load, leases under bounded clock drift, fencing tokens, and leader election in Chubby, ZooKeeper, etcd and Raft.
