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

- [[systems/distributed-systems/case-studies/google-file-system|The Google File System]] (2003) does not guarantee that the copies of a file are identical, or that an appended record is stored only once. The note covers the checks that a reading program needs and the failures that no reader can repair. The system uses a [[systems/distributed-systems/foundations/failure-detectors-leases-leader-election|lease]] to choose the server that orders the writes.
- [[systems/distributed-systems/case-studies/bigtable|Bigtable]] (2006) changes a single row atomically, but never two together. The note covers how a read finds its data on disk and what it costs, how tablets are split and moved between servers without copying data, and why a server crash loses no accepted write. Bigtable's files resemble the [[systems/databases/foundations/ch3-storage-and-retrieval|sorted files of a storage engine]], but any server can open them.
- [[systems/distributed-systems/case-studies/dynamo-db|Dynamo]] (2007) accepts writes while its nodes cannot reach each other, so a read may return two versions of a shopping cart for the application to merge. The note covers how versions are compared, what a reader may get after an outage, and which quorum settings make stale reads less likely.

The Google File System comes first because Bigtable stores its files there. Dynamo does not depend on the other two. It uses [[systems/distributed-systems/foundations/clocks|vector clocks]] to distinguish an older version from a concurrent one.
