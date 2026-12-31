---
title: Distributed Storage Case Studies
category: Distributed Systems
tags:
  - storage-systems
  - papers
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Three storage systems from Google and Amazon, the Google File System, Bigtable and Dynamo: what each guarantees, what it leaves out, and what applications have to do as a result."
authors:
  - elimelt
  - claude-opus-5-5
---

These notes cover three storage systems from Google and Amazon, described in papers published between 2003 and 2007. Each omits a guarantee that would make it more complex, slower or less available, and leaves the remaining work to its applications.

- [[systems/distributed-systems/case-studies/google-file-system|The Google File System]] (2003) does not guarantee that the copies of a file are identical, or that an appended record is stored only once. Reading programs have to remove fragments and duplicates, and some failures cannot be repaired by a reader. A [[systems/distributed-systems/foundations/failure-detectors-leases-leader-election|lease]] determines which server orders the writes.
- [[systems/distributed-systems/case-studies/bigtable|Bigtable]] (2006) changes a single row atomically, but never two together. The note covers how a read finds its data on disk and what it costs, how tablets (the ranges of rows that make up a table) are split and moved between servers without copying data, and why a server crash loses no accepted write. Bigtable's files resemble the [[systems/databases/foundations/ch3-storage-and-retrieval|sorted files of a storage engine]], but any server can open them.
- [[systems/distributed-systems/case-studies/dynamo-db|Dynamo]] (2007) accepts writes while its nodes cannot reach each other, so a read may return two versions of a shopping cart for the application to merge. How often a read misses a recent write depends on how many copies each read and write waits for, during normal operation and after an outage.

The Google File System comes first because Bigtable stores its files there. Dynamo does not depend on the other two. It uses [[systems/distributed-systems/foundations/clocks|vector clocks]] to distinguish an older version from a concurrent one.
