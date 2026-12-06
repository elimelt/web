---
title: Disconnected Operation
aliases:
  - distributed-systems/disconnected-operation
  - systems/distributed-systems/disconnected-operation
category: Distributed Systems
tags:
  - disconnected-operation
  - distributed-systems
  - conflict-resolution
  - eventual-consistency
date: 2024-12-08
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: How systems accept writes while disconnected, with Coda, Git and offline-capable web apps as examples, and how divergent copies are detected and merged on reconnection.
sources:
  - title: Kistler and Satyanarayanan (1992), Disconnected Operation in the Coda File System, ACM TOCS 10(1)
    url: https://doi.org/10.1145/146941.146942
    type: paper
  - title: Coda File System project page (CMU)
    url: https://coda.cs.cmu.edu/
    type: docs
  - title: "Google Drive Blog (2010), What's different about the new Google Docs: Conflict resolution"
    url: https://drive.googleblog.com/2010/09/whats-different-about-new-google-docs_22.html
    type: blog
  - title: git-merge-base documentation
    url: https://git-scm.com/docs/git-merge-base
    type: docs
  - title: Kleppmann, Wiggins, van Hardenberg, McGranaghan (2019), Local-first software, Onward!
    url: https://www.inkandswitch.com/essay/local-first/
    type: paper
---

**Disconnected operation** is the continued reading and writing of data by a client that cannot communicate with the rest of the system. The client writes to a local copy and synchronizes with the rest of the system when connectivity returns. Since two clients can modify the same data while apart, writes can conflict, and conflicts are resolved either automatically or by a human.

A system that accepts writes on both sides of a partition gives up [[systems/distributed-systems/replication-and-consistency/consistency|strong consistency]] for availability, and replicas converge only after they exchange updates. Each such system decides which data is local before a disconnection, how writes are recorded during it, and how divergent copies are reconciled afterwards: first detecting that two writes conflict, then resolving the conflict.

Systems follow one of two communication models.

- Clients communicate only with a central service (Coda, SVN). A disconnected Coda client logs its updates and replays them to the server on reconnection. An SVN working copy holds uncommitted edits offline, but a commit requires the server.
- Clients communicate with the service and with each other (Git). Each copy holds the full history, and changes are merged on each exchange with whichever peer a client connects to.

## Coda

[Coda](https://coda.cs.cmu.edu/) is a distributed file system from CMU that caches whole files on clients. Its cache manager, Venus, moves between three states described in [Kistler and Satyanarayanan (1992)](https://doi.org/10.1145/146941.146942).

- **Hoarding** (connected). Venus caches files ahead of a disconnection. A per-workstation hoard database lists pathnames the user cares about, with optional priorities, and a hoard walk every 10 minutes refills the cache accordingly. A cache miss while disconnected returns an error by default, so what was hoarded bounds what can be used.
- **Emulation** (disconnected). Venus serves reads from the cache and records each mutating operation in a per-volume replay log. The log is compacted as it grows: a `store` record makes earlier `store` records for the same file redundant, so editing and saving one file 50 times leaves a single record.
- **Reintegration** (reconnected). Venus sends the log to the servers one volume at a time, and each server replays it in a single transaction that aborts on any error. Every replica carries a *storeid* naming its last update; if the storeid in the log differs from the server's, another client changed the object meanwhile, and the server reports a conflict.

A failed reintegration merges nothing. Venus saves the replay log to a local file and discards the affected cache entries, and the user replays the file selectively or in full with a repair tool. Manual repair was acceptable because conflicts were rare: in AFS traces over 99% of modifications were by the same user as the previous one, and in a year of use the authors saw virtually no cross-partition conflicts between users.

```mermaid
sequenceDiagram
    participant C as Venus (client)
    participant S as Server

    Note over C,S: Hoarding: cache the files<br/>listed in the hoard database
    Note over C,S: Network partition
    C->>C: Emulation: serve from cache, append to replay log
    Note over C,S: Reconnection
    C->>S: Reintegration: send replay log for a volume
    alt Storeids match
        S-->>C: Log replayed in one transaction
    else Another client updated the object
        S-->>C: Transaction aborts,<br/>log saved for manual repair
    end
```

## Offline-capable web apps

Gmail and Google Docs support offline editing with a local cache plus a queue of pending changes, sent to the server on reconnection. Google Docs represents edits as operations and uses [operational transformation](https://drive.googleblog.com/2010/09/whats-different-about-new-google-docs_22.html) (OT): an operation generated against an older version of the document is rewritten against the operations applied since. In the post's example, one editor deletes characters 9 to 11 of `EASY AS 123` while another inserts `IT` at the start; the deletion must shift right by two characters, or it removes the wrong text.

> [!info] Version vectors
> Detecting a conflict means telling a superseding update from a concurrent one. A **version vector** has one counter per replica, incremented when that replica updates the object. Version $(2, 1)$ dominates $(1, 1)$ because every entry is at least as large, so it can replace it. Versions $(2, 1)$ and $(1, 2)$ are concurrent, since each replica made an update the other has not seen, and they must be merged. The comparison is the same as for [[systems/distributed-systems/foundations/clocks|vector clocks]].

## Source code control

In source control, disconnected operation is the normal mode: each client works on its own copy and syncs occasionally and manually. The recorded history makes a late merge tractable. Git finds the [merge base](https://git-scm.com/docs/git-merge-base), the best common ancestor of the two commits, and performs a three-way merge against it. If a line read `x = 1` in the base, one branch changed it to `x = 2` and the other left it alone, the merge keeps `x = 2`. From the two versions alone there is no way to tell which side changed the line. If both branches changed it, Git stops and marks the conflict for manual resolution.

## Building apps around local storage

In the [local-first](https://www.inkandswitch.com/essay/local-first/) application model, the application reads and writes a local storage engine (SQLite, LevelDB) and synchronizes with a server or with peers when online. The difficulty lies in synchronization, in particular conflict resolution.

### Conflict resolution

Concurrent versions are resolved in one of four ways.

- **One side wins.** Client wins, server wins and last write wins keep one version and discard the other without any error. Last write wins orders writes by timestamp, so it depends on [[systems/distributed-systems/foundations/clocks|clocks]] that may disagree.
- **Merge with history.** A three-way merge, as in Git, combines changes to different parts of the data and reports the rest as conflicts.
- **Merge by operations.** OT transforms concurrent operations against each other; in Google Docs the server fixes their order. [[systems/distributed-systems/replication-and-consistency/crdts|CRDTs]] are data types whose concurrent updates commute, so replicas that have received the same set of updates reach the same state without a central server ordering them.
- **Manual resolution.** Both versions are kept for the user to choose between, as in Coda after a failed reintegration or Git for a conflicting hunk.

## Related notes

- [[systems/distributed-systems/replication-and-consistency/consistency|consistency]]
- [[systems/distributed-systems/foundations/clocks|clocks]]
- [[systems/distributed-systems/replication-and-consistency/crdts|CRDTs]]
- [[systems/distributed-systems/case-studies/dynamo-db|Dynamo]]
