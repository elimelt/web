---
title: Distributed Storage Case Studies
category: Distributed Systems
tags:
  - distributed systems
  - storage
  - papers
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Paper notes on three production storage systems from Google and Amazon, the Google File System, Bigtable and Dynamo."
authors:
  - elimelt
  - claude-opus-5-5
---

Between 2003 and 2007, Google and Amazon published papers on storage systems they ran in production, each stating the workload and failures its design assumed. GFS (SOSP 2003) stores large files as replicated chunks under a single master and orders concurrent writes with leases. Bigtable (OSDI 2006) stores structured data as tablets on GFS and uses Chubby for coordination. Dynamo (SOSP 2007) keeps writes available during failures by accepting divergent versions, using consistent hashing, vector clocks and sloppy quorums.

GFS comes first because Bigtable stores its files in it. Dynamo is independent of both. It applies [[systems/distributed-systems/scaling/sharding|consistent hashing]], [[systems/distributed-systems/foundations/clocks|vector clocks]] and the weak models of [[systems/distributed-systems/replication-and-consistency/consistency|consistency models]].

## Google

- [[systems/distributed-systems/case-studies/google-file-system|Google File System (GFS) Overview]]: the single-master architecture, chunk-based storage, the relaxed consistency model, and the lease-based write path, with a simulation of that path and measurements of pipelined data push.
- [[systems/distributed-systems/case-studies/bigtable|Bigtable, A Distributed Storage System for Structured Data]]: the data model, tablet architecture, the use of GFS and Chubby, and the refinements that make reads and recovery fast, with a simulation of cached tablet lookups and measurements of Bloom filters, block size and log replay in RocksDB.

## Amazon

- [[systems/distributed-systems/case-studies/dynamo-db|Dynamo: Amazon's Highly Available Key-value Store]]: consistent hashing with virtual nodes, vector-clock versioning, N, R, W quorums, hinted handoff, Merkle-tree anti-entropy and gossip membership, a simulation of stale reads driven by published latency fits, and how Amazon DynamoDB differs.
