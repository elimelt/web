---
title: Databases and Data-Intensive Systems
category: Databases
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: "Follow a question through a database: how it is asked, planned and answered, what it may see of other people's changes, and what survives a crash or the loss of a machine."
---

Follow one question through a database and you pass most of what a database does. The notes are listed in the order in which the question meets them.

1. **Asking it.** [[systems/databases/foundations/ch2-data-models-and-query-languages|Documents, tables or a graph]]: say which questions each can answer from one place, and which it has to search for. (DDIA 2)
2. **Planning it.** [[systems/databases/query-planning-and-joins|A plan made from guesses]]: find the line where the database guessed wrong, and what to change.
3. **Finding the rows.** [[systems/databases/foundations/ch3-storage-and-retrieval|When to do the sorting]]: predict what reads and writes will cost in a given storage engine. (DDIA 3)
4. **Sharing them with others.** First [[systems/databases/transactions-serializability-isolation|pick an isolation level]], or a cheaper statement that does the job. Then [[systems/databases/mvcc-snapshot-isolation|work out which version of a row]] a session sees, and why an idle one keeps old versions on disk.
5. **Surviving a crash.** [[systems/databases/write-ahead-logging-and-recovery|A log written first]]: say what recovery will repair, wherever the power fails.
6. **Asking another machine.** Followers replay that log, so [[systems/databases/distributed-data/ch5-replication|an answer can be out of date]]. (DDIA 5) [[systems/databases/distributed-data/preface|Which machines hold the copies]] decides what a power cut can destroy. (DDIA, part II)
7. **Reading the bytes.** [[systems/databases/foundations/ch4-encoding-and-evolution|Old and new programs on one record]]: tell a safe schema change from one that is misread without an error. (DDIA 4)
8. **Asking about everything.** [[systems/databases/derived-data/ch10-batch-processing|A job over the whole data set]]: see what it has to move between machines, and what one very common key does to it. (DDIA 10)

DDIA is Martin Kleppmann's *Designing Data-Intensive Applications*, with the first edition's chapter numbers. If you read along, begin with [[systems/databases/foundations/ch1-reliable-scalable-and-maintainable-applications|chapter 1]], which turns “reliable” and “scalable” into claims that can be checked. If you don't, start with storage and then transactions, which the steps after them lean on.

What several machines can promise one another is the subject of [[systems/distributed-systems/index|distributed systems]].
