---
title: Distributed Storage Case Studies
category: Distributed Systems
tags:
  - storage-systems
  - papers
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Three storage systems from Google and Amazon, each read for what it doesn't promise, why its authors could leave that out, and who does the missing work."
authors:
  - elimelt
  - claude-opus-5-5
---

A storage system that promises less can be simpler or faster, or keep running where another would stop. The three papers here come from Google and Amazon, between 2003 and 2007. For each, ask what was left out and who has to make up for it. Start with the first, which is the shortest.

**The Google File System (2003)** doesn't promise that the copies of a file are the same, or that a record is in it only once. The programs that read the file have to cope. [[systems/distributed-systems/case-studies/google-file-system|Repairing a file as you read it]] shows which checks such a program needs, and what no reader can repair. The system also shows a [[systems/distributed-systems/foundations/failure-detectors-leases-leader-election|lease]] at work, which decides who puts the writes in order.

**Bigtable (2006)** changes a single row atomically, but never two together. Its tables can be cut up and moved between servers without copying the data. [[systems/distributed-systems/case-studies/bigtable|Following a read down to the disk]] lets you predict which requests are cheap, and explain why a crashed server takes no accepted write with it. Read it after the file system, which is where Bigtable keeps its files. These are built like the [[systems/databases/foundations/ch3-storage-and-retrieval|sorted files of a storage engine]], but any server can open them.

**Dynamo (2007)** goes on accepting writes while its nodes can't reach each other, so it may hand back two versions of a shopping cart and leave the application to merge them. [[systems/distributed-systems/case-studies/dynamo-db|Working through its versions and quorums]] lets you say what a reader may get after an outage, and which settings make a stale answer less likely. It doesn't depend on the other two, but [[systems/distributed-systems/foundations/clocks|vector clocks]] help, since they are how it tells an old version from a rival one.
