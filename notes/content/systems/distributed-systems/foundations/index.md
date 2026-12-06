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
status: evergreen
description: "Index of the foundational distributed systems notes: remote procedure call, clocks and event ordering, global snapshots, mutual exclusion, and failure detection."
---

Machines in a distributed system share no clock or memory and learn about each other only through messages that can be delayed or lost. These notes build the vocabulary the rest of the section uses: how a remote call differs from a local one, how logical clocks order events, how to take a consistent snapshot, how processes take turns without shared memory, and how they decide that a peer has failed.

## Reading order

1. [[systems/distributed-systems/foundations/RPC|Remote Procedure Call (RPC)]]
2. [[systems/distributed-systems/foundations/clocks|Clocks]]
3. [[systems/distributed-systems/foundations/ordering-events-in-distributed-systems|Time, Clocks, and the Ordering of Events in a Distributed System]]
4. [[systems/distributed-systems/foundations/consistent-global-state|Consistent Global State in Distributed Systems]]
5. [[systems/distributed-systems/foundations/mutual-exclusion|Distributed Mutual Exclusion]]
6. [[systems/distributed-systems/foundations/failure-detectors-leases-leader-election|Failure Detectors, Leases, and Leader Election]]
