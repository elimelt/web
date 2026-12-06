---
title: Scalable Distributed Data Systems
aliases:
  - designing-data-intensive-applications/part-2-distributed-data/preface
category: Database Systems
tags:
  - distributed-systems
  - scalability
  - fault-tolerance
  - shared-nothing-architecture
date: 2023-12-26
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: The preface to part 2 of Designing Data-Intensive Applications, which gives the reasons for distributing data across machines, contrasts shared memory, shared disk, and shared nothing architectures, and introduces replication and partitioning.
sources:
  - title: Designing Data-Intensive Applications, Martin Kleppmann
    url: https://dataintensive.net/
    type: book
  - title: "Scalability! But at what COST?, McSherry, Isard, and Murray, HotOS 2015"
    url: https://www.usenix.org/conference/hotos15/workshop-program/presentation/mcsherry
    type: paper
---

Part 2 of [Designing Data-Intensive Applications](https://dataintensive.net/) by Martin Kleppmann treats data systems that run on multiple machines. Its preface gives the reasons for distributing data, contrasts three hardware architectures for doing so, and introduces replication and partitioning. The rest of the part assumes the shared nothing architecture.

## Why distribute data

The motivations for running a data system on multiple machines parallel the concerns of a single-machine system:

- **Scalability.** Data volume, read load, or write load exceeds what one machine can handle, so it is split between machines.
- **Fault tolerance.** The system keeps serving requests when a machine, or a whole datacenter, fails.
- **Latency.** Each user is served from a nearby datacenter. Light in optical fibre travels at about 200,000 km/s, so a London to Sydney round trip (about 17,000 km each way) takes at least 170 ms before any processing.

## Scaling up: shared memory

Scaling up (vertical scaling) means buying a more powerful machine. In a **shared memory architecture**, many CPUs, memory modules, and disks run under one operating system, and a fast interconnect lets any CPU access any memory or disk. Its cost grows faster than linearly: a machine with twice the CPUs, RAM, and disk typically costs well over twice as much, and because of internal bottlenecks it cannot necessarily handle twice the load. It also sits in one location, so it does not help latency or survive the loss of a datacenter.

Even one large machine is not uniform. A CPU socket reaches its local memory faster than another socket's ([[systems/scheduling/2-parallel-and-multiprocessor/numa-aware-scheduling-and-locality|NUMA]]), so efficient use means giving each CPU mostly nearby data, which is partitioning inside one machine. The [[systems/research/os-and-virtualization/barrelfish|Multikernel]] goes further and runs a multicore machine as a distributed system of per-core kernels that exchange messages.

## Shared disk

A **shared disk architecture** gives each machine its own CPUs and memory, while all machines store data on an array of disks shared over a fast network. It is used for some data warehousing workloads, but contention for the disks and the overhead of locking limit how far it scales.

## Scaling out: shared nothing

In a **shared nothing architecture** (horizontal scaling), each machine, physical or virtual, is a **node** with its own CPU, memory, and disk, and nodes coordinate only by sending messages over an ordinary network. No special hardware is needed, so nodes can be whatever machines have the best price/performance, and they can span regions, which serves fault tolerance and latency as well as [[systems/databases/foundations/ch1-reliable-scalable-and-maintainable-applications|scalability]].

Because coordination happens entirely in software, applications must cope with messages that are delayed or lost, nodes that fail independently, and [[systems/distributed-systems/foundations/clocks|clocks]] that disagree. Kleppmann focuses on shared nothing because it demands the most care from application developers, not because it suits every workload. Distribution also has overhead. McSherry, Isard, and Murray [found](https://www.usenix.org/conference/hotos15/workshop-program/presentation/mcsherry) that many published data-parallel systems needed hundreds of cores to beat a competent single-threaded program; for 20 iterations of PageRank on a Twitter graph, Spark on 128 cores took 857 s and one thread took 300 s.

## Replication and partitioning

Data is distributed across nodes in two ways, which are usually combined:

- **[[systems/databases/distributed-data/ch5-replication|Replication]]** keeps a copy of the same data on several nodes, possibly in different locations, for redundancy and read throughput.
- **Partitioning** ([[systems/distributed-systems/scaling/sharding|sharding]]) splits a large dataset into partitions assigned to different nodes, dividing storage and write load.

For example, 12 partitions with three replicas each make 36 partition replicas; spread over 6 nodes, each node holds 6, and losing any one node leaves every partition with two copies.

Later chapters cover [[systems/databases/transactions-serializability-isolation|transactions]], network and clock faults, [[systems/distributed-systems/replication-and-consistency/consistency|consistency]], and [[systems/distributed-systems/consensus-and-commit/paxos-intro|consensus]].

## Sources

- [Designing Data-Intensive Applications](https://dataintensive.net/), Martin Kleppmann, part 2 preface
- Frank McSherry, Michael Isard, and Derek G. Murray, [Scalability! But at what COST?](https://www.usenix.org/conference/hotos15/workshop-program/presentation/mcsherry), HotOS 2015

## Related notes

- [[systems/databases/distributed-data/ch5-replication|replication]]
- [[systems/distributed-systems/scaling/sharding|Sharding]]
- [[systems/research/os-and-virtualization/barrelfish|The Multikernel, A new OS architecture for scalable multicore systems]]
- [[systems/databases/foundations/ch1-reliable-scalable-and-maintainable-applications|Fundamentals of Data-Intensive Application Design and Scalability]]
- [[ml/recommender-systems/intro-mapreduce-spark|Distributed Computing for Data Mining]]
- [[systems/research/networking/development-of-the-dns|Development of the Domain Name System]]
