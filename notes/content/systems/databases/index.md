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

Follow one question and you pass most of what a database does. If this is new to you, start at step 3. It needs no other note and explains the pages that step 5 repairs. Then read on in order, and take steps 1 and 2 when you like.

1. **Asking it.** [[systems/databases/foundations/ch2-data-models-and-query-languages|Documents, tables or a graph]]: decide what can be stored inside what, and what a copy costs when it changes. (DDIA 2)
2. **Planning it.** [[systems/databases/query-planning-and-joins|A plan made from guesses]]: find where the database guessed wrong, and what to change.
3. **Finding the rows.** [[systems/databases/foundations/ch3-storage-and-retrieval|When to do the sorting]]: say why scattered writes cost a B-tree more than a log-structured store, and what that store pays instead. (DDIA 3)
4. **Sharing them with others.** [[systems/databases/transactions-serializability-isolation|Pick an isolation level]], or a cheaper statement that does the job. Then [[systems/databases/mvcc-snapshot-isolation|work out which version of a row]] a session sees, and why an idle one keeps old versions on disk.
5. **Surviving a crash.** [[systems/databases/write-ahead-logging-and-recovery|A log written first]]: say what recovery will repair, whenever the power fails.
6. **Asking another machine.** Followers replay that log, so [[systems/databases/distributed-data/ch5-replication|an answer can be out of date]]. (DDIA 5) [[systems/databases/distributed-data/preface|Which machines hold the copies]] decides how likely a power cut is to destroy data. (DDIA, part II)
7. **Sending the bytes.** [[systems/databases/foundations/ch4-encoding-and-evolution|Old and new programs on one record]]: tell a safe schema change from one that is misread without an error. (DDIA 4)
8. **Asking about everything.** [[systems/databases/derived-data/ch10-batch-processing|A job over the whole data set]]: see what has to move between machines, and what one very common key does. (DDIA 10)

DDIA is Martin Kleppmann's *Designing Data-Intensive Applications*, first edition. If you read along, begin with [[systems/databases/foundations/ch1-reliable-scalable-and-maintainable-applications|chapter 1]], which tells a fault from a failure and describes load and speed in numbers.

For what several machines can promise, see [[systems/distributed-systems/index|distributed systems]].
