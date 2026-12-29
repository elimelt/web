---
title: Replication and Consistency
category: Distributed Systems
tags:
  - replication
  - consistency
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "What a reader may see while copies of the same data differ, from the newest value only, through an earlier one, to two versions at once that somebody has to merge."
authors:
  - elimelt
  - claude-opus-5-5
---

Copies of the same data can't all change at the same instant. What may somebody read in the meantime?

Start with [[systems/distributed-systems/replication-and-consistency/consistency|what each guarantee allows]]. It teaches you to take the answers that clients got and say which promises they are compatible with. The other notes can be read in any order, and are sorted here from the strictest answer to the loosest.

## Only the newest value

Every read has to come from a copy that can't be out of date, or wait for one.

- [[systems/distributed-systems/replication-and-consistency/primary-backup|One server in charge]]: decide from a few pings which server may take over, so that no confirmed write is lost. Where even that decision needs to survive crashes, [[systems/distributed-systems/consensus-and-commit/index|a majority]] makes it.
- [[systems/distributed-systems/replication-and-consistency/distributed-cache-coherence|Caches in front of a database]]: find out how one can stay wrong for good, and what it costs to call copies back before a write. Copies that nobody keeps track of can only expire, so part of this note belongs in the next group.

## An earlier value

- [[systems/databases/distributed-data/ch5-replication|Followers that lag behind a leader]]: keep people from losing sight of their own message, and choose what a commit waits for. The note is part of the databases section.

## Two values at once

If every copy accepts writes even while it is cut off, somebody has to put the results together later.

- [[systems/distributed-systems/replication-and-consistency/disconnected-operation|A laptop off the network]]: predict what it will send on its return, and what will clash.
- [[systems/distributed-systems/replication-and-consistency/crdts|Data that merges by itself]]: design a type whose copies agree in whatever order changes arrive, and recognize the promises that no merge can keep.
- [[systems/distributed-systems/case-studies/dynamo-db|Amazon's shopping cart]]: see what a store returns when it accepts both sides of a split and leaves the choice to the application.
