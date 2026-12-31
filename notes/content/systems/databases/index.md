---
title: Databases and Data-Intensive Systems
category: Databases
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: "Notes on databases: storage engines and recovery, data models and query planning, transactions, replication, encoding and batch processing, with the matching chapters of Designing Data-Intensive Applications."
---

These notes cover how a database stores, queries and protects data, on one machine and on several. "DDIA" gives the matching chapter of Martin Kleppmann's *Designing Data-Intensive Applications*, first edition.

[[systems/databases/foundations/ch1-reliable-scalable-and-maintainable-applications|Reliable, scalable, and maintainable applications]] (DDIA 1) defines faults, failures, load parameters and response-time percentiles. Readers of the book can start there, and others with storage and retrieval.

## Storage and recovery

1. [[systems/databases/foundations/ch3-storage-and-retrieval|Storage and retrieval]] (DDIA 3): how B-trees, log-structured merge-trees and column stores trade write cost against read cost.
2. [[systems/databases/write-ahead-logging-and-recovery|Write-ahead logging and recovery]]: how a log written before the data pages preserves committed transactions through a crash. It uses the pages described in the first note.

## Transactions

1. [[systems/databases/transactions-serializability-isolation|Transactions and isolation levels]]: what each level of PostgreSQL and MySQL permits, and when a weaker one is sufficient.
2. [[systems/databases/mvcc-snapshot-isolation|MVCC and snapshot isolation]]: how a snapshot determines which version of a row a query sees, and why an idle transaction keeps old versions on disk.

## Data models and queries

These two can be read at any point.

- [[systems/databases/foundations/ch2-data-models-and-query-languages|Data models and query languages]] (DDIA 2): when to nest records in documents, and path queries in SQL and in Cypher, a language for graph databases.
- [[systems/databases/query-planning-and-joins|Query planning and joins]]: how wrong row estimates lead to slow plans, and how to correct them.

## Several machines

- [[systems/databases/distributed-data/ch5-replication|Replication]] (DDIA 5): replication lag, stale reads and failover. Followers replay the leader's log, which the note on write-ahead logging explains.
- [[systems/databases/distributed-data/preface|Replica placement]] (DDIA, part II): how the choice of machines for three copies determines the probability of data loss.
- [[systems/databases/foundations/ch4-encoding-and-evolution|Encoding and evolution]] (DDIA 4): which schema changes let old and new programs read each other's records.
- [[systems/databases/derived-data/ch10-batch-processing|Batch processing]] (DDIA 10): the MapReduce shuffle, joins and skewed keys.

[[systems/distributed-systems/index|Distributed systems]] covers consistency and agreement between machines.
