---
title: Google File System (GFS) Overview
aliases:
  - distributed-systems/google-file-system
  - systems/distributed-systems/google-file-system
category: Distributed Systems
tags:
  - distributed-storage
  - google
  - paper-notes
  - directories
  - fault-tolerance
  - atomicity
  - lru
date: 2024-05-21
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Paper notes on GFS (SOSP 2003) covering its single-master architecture, chunk-based storage, relaxed consistency model, and the lease-based write path.
sources:
  - title: "The Google File System (SOSP 2003)"
    url: https://static.googleusercontent.com/media/research.google.com/en//archive/gfs-sosp2003.pdf
    type: paper
---

The Google File System (GFS), described in the [SOSP 2003 paper](https://static.googleusercontent.com/media/research.google.com/en//archive/gfs-sosp2003.pdf) by Ghemawat, Gobioff and Leung, is a distributed file system for large data-processing workloads on commodity hardware. A single master holds all metadata, files are split into 64 MB chunks replicated across chunkservers, and clients exchange file data directly with chunkservers.

The design shows how far a single master can scale when the workload is known in advance. Its consistency model is weaker than POSIX: concurrent writes can mingle, and record appends can duplicate, so applications are written to tolerate both. GFS is also the storage layer under [[systems/distributed-systems/case-studies/bigtable|Bigtable]].

## Problem

GFS is designed around a workload unlike that of traditional file systems:

- It runs on commodity hardware, so component failure is the common case and must be detected and recovered from continuously
- It stores a few million files, each typically 100 MB or larger; small files are supported but not optimized for
- Reads are large streaming reads of hundreds of KB to 1 MB or more each, or small random reads of a few KB
- Writes are mostly large sequential appends, and files are seldom modified once written
- Files often serve as producer-consumer queues with hundreds of concurrent appenders, so concurrent appends need well-defined semantics
- High sustained bandwidth matters more than low latency

> [!quote] Workload assumptions, from the [paper's introduction](https://static.googleusercontent.com/media/research.google.com/en//archive/gfs-sosp2003.pdf)
> "First, component failures are the norm rather than the exception. [...] Second, files are huge by traditional standards. Multi-GB files are common."

## Interface

The interface resembles a conventional file system's, but is not POSIX: files live in a directory hierarchy, are named by path, and support *create*, *delete*, *open*, *close*, *read* and *write*. GFS adds two operations:

- *Snapshot* copies a file or directory tree at low cost by copying only metadata; a shared chunk is copied on its first write afterwards
- *Record append* lets many clients append to one file concurrently, writing each record atomically at an offset GFS chooses ([below](#record-append))

## Architecture

A GFS cluster is one *master* plus multiple *chunkservers*, accessed by multiple *clients*. Each component is a user-level server process on a commodity Linux machine, and a client and a chunkserver can share a machine at some reliability cost.

Files are made of fixed-size *chunks*, each identified by an immutable, globally unique 64-bit *chunk handle* assigned by the master. Chunkservers store chunks as Linux files on local disk and serve reads and writes by chunk handle and byte range. Each chunk has three replicas by default.

The master maintains all filesystem metadata: the namespace, access control information, file-to-chunk mappings, and chunk locations. It exchanges periodic *HeartBeat* messages with chunkservers to send instructions and collect their state.

The GFS client library is linked into each application. Metadata operations go to the master, but file data moves directly between clients and chunkservers. Clients cache metadata but not file data, since most applications stream through files too large to cache, and chunkservers rely on the Linux buffer cache.

In the diagram below, dashed edges carry metadata and thick edges carry file data, which never passes through the master.

```mermaid
flowchart LR
    C["Client<br/><i>GFS client library</i>"]
    M["Master<br/><i>namespace, file→chunk map,<br/>chunk locations</i>"]

    subgraph CS["Chunkservers"]
        CS1["Chunkserver 1"]
        CS2["Chunkserver 2"]
        CS3["Chunkserver 3"]
    end

    C -.->|"metadata: file name + chunk index<br/>→ chunk handle + replica locations"| M
    M -.->|"HeartBeat: state,<br/>instructions, lease grants"| CS

    C ==>|"data: read/write by chunk<br/>handle + byte range"| CS1
    C ==> CS2
    C ==> CS3
```

## Single master

A single master simplifies the design, since placement and replication decisions can use global knowledge. For this to scale, the master's involvement in reads and writes has to be minimal.

A read in the common case proceeds as follows, and a client often batches several chunks into one master request.

1. Using the fixed chunk size, the client translates a file name and byte offset into a chunk index; byte offset 200,000,000 falls in chunk $\lfloor 2 \times 10^8 / 2^{26} \rfloor = 2$
2. The client sends the file name and chunk index to the master, which replies with the chunk handle and replica locations
3. The client caches the result, keyed by file name and chunk index
4. The client reads from one replica, usually the closest, without contacting the master again until the cache entry expires or the file is reopened

If the master fails, infrastructure outside GFS restarts it elsewhere from its replicated [operation log](#operation-log), behind the same DNS name. Read-only *shadow masters*, lagging by fractions of a second, serve metadata meanwhile.

## Chunk size

Chunks are 64 MB. Each replica is a Linux file extended only as needed, and this lazy allocation avoids internal fragmentation. Large chunks reduce master traffic, since a client can cache locations for a multi-TB working set; let a client keep one persistent TCP connection to a chunkserver for many operations; and keep the master's metadata small enough to hold in memory.

The disadvantage is hotspots. A small file may be a single chunk, so many clients reading it at once overload the few chunkservers that hold it. This was rare in practice, since applications mostly read large files sequentially.

> [!warning] Hotspots
> Google encountered this when an executable stored in GFS was launched on hundreds of machines at once, overloading the few chunkservers holding its single chunk. The fix was a higher replication factor on such files plus staggered start times. The paper proposes, as a possible long-term solution, allowing clients to read the data from other clients.

## Metadata

The master stores three kinds of metadata, all in memory:

- File and chunk namespaces
- File-to-chunk mappings
- The location of each chunk's replicas

The first two are also persisted in an *operation log*, on the master's disk and on remote machines. The third is not persisted.

### In-memory data structures

In-memory metadata makes master operations fast and lets the master periodically scan its whole state for garbage collection, re-replication and load balancing. Memory therefore bounds the filesystem's size, but loosely: the master keeps under 64 bytes per 64 MB chunk (most chunks are full) and, with prefix-compressed names, under 64 bytes per file. One PiB of file data is $2^{50} / 2^{26} = 2^{24} \approx 16.8$ million chunks, under 1 GiB of chunk metadata. The larger of the paper's two measured clusters stored 155 TB with 60 MB of master metadata.

### Chunk locations

The master asks each chunkserver for its chunk list at startup and whenever the chunkserver joins. Chunkservers join, leave, fail and restart, and a failed disk takes its chunks with it, so the chunkserver is the authority on what it holds, and a persistent copy at the master would drift out of sync. After startup the master stays current through HeartBeats and because it places every chunk.

### Operation log

The operation log is the only persistent record of metadata, and it also defines the serialization order of concurrent operations. A metadata change is acknowledged only after its batched log record is flushed locally and on remote replicas. Recovery loads the latest checkpoint, a compact B-tree-like image that can be memory-mapped without parsing, and replays the log after it.

## Consistency model

### Guarantees

File namespace mutations are atomic, since they execute at the single master under locking and the operation log orders them. File data mutations have looser guarantees, stated per file region:

> [!info] Region states
> - **Defined**: the region is consistent and reflects a mutation in its entirety, so every client sees the same data and it is exactly what one writer wrote
> - **Consistent but undefined**: all clients see the same data, but it consists of mingled fragments of concurrent mutations rather than the data of any single one
> - **Inconsistent**: a mutation failed, and different clients may see different data at different times

The paper's Table 1 summarizes the outcomes:

- **Write**: a serial success leaves the region defined, concurrent successes leave it consistent but undefined, and a failure leaves it inconsistent
- **Record append**: a success, serial or concurrent, leaves defined regions interspersed with inconsistent ones, and a failure leaves an inconsistent region

Concurrent writes leave a region undefined because the client library splits a large write into per-chunk operations, and each chunk's primary orders its own. Two clients writing the same 100 MB range can each land last in a different chunk; the replicas agree, but the region matches neither write.

After a sequence of successful mutations, the mutated region is defined and holds the last mutation's data. GFS ensures this by applying mutations in the same order on every replica, and by using chunk version numbers, incremented with each new lease, to detect replicas that missed mutations while down. The master never hands out stale replicas, but a client with cached locations can read one until the cache entry expires or the file is reopened; for append-mostly files that usually yields a premature end of chunk rather than outdated data.

Chunkservers checksum their data and restore corrupted chunks from valid replicas. A chunk is lost only if all replicas fail before GFS reacts, typically within minutes, and then reads return an error, not corrupted data.

### Implications for applications

Applications rely on appends instead of overwrites, on checkpointing, and on self-validating, self-identifying records. A single writer renames a finished file atomically or checkpoints its progress, and readers stop at the last checkpoint. Readers of record-appended files skip padding and fragments by per-record checksums and drop duplicates by unique record IDs.

## System interactions

### Leases and mutation order

A mutation (a write or record append) is applied at every replica of a chunk, in an order set by a [[systems/distributed-systems/foundations/failure-detectors-leases-leader-election#Leases|lease]].

1. The master grants a chunk lease, with an initial timeout of 60 seconds, to one replica, making it the *primary*
2. The primary picks a serial order for all mutations to the chunk
3. All replicas apply mutations in the primary's order

While the chunk is being mutated, the primary extends its lease through requests piggybacked on HeartBeats. The master can revoke a lease early. If it loses contact with the primary, it waits for the lease to expire before granting a new one, so two primaries never hold valid leases at once.

### The write path

1. The client asks the master which replica holds the lease, and the master grants one if none does
2. The master replies with the primary and secondaries, which the client caches until the primary becomes unreachable or loses the lease
3. The client pushes the data to all replicas, which hold it in an LRU buffer until it is used or ages out
4. Once every replica acknowledges the data, the client sends the primary a write request identifying it. The primary assigns consecutive serial numbers to the mutations it receives, possibly from multiple clients, and applies them in that order
5. The primary forwards the write request to the secondaries, which apply mutations in the same serial order
6. The secondaries acknowledge to the primary
7. The primary replies to the client. If any replica failed, the write may have succeeded at the primary and some secondaries, leaving the region inconsistent; the client retries steps 3 to 7 a few times, then restarts from step 1

Data flow (step 3) is decoupled from control flow (steps 4 to 7), so data can follow the network topology whichever replica is primary. The client sends the data only to the closest replica, which forwards it to the closest replica that lacks it, and so on, each forwarding as soon as bytes arrive. Pushing $B$ bytes to $R$ replicas then takes about $B/T + RL$, for link throughput $T$ and per-hop latency $L$. With the paper's 100 Mbps links and $L$ well under 1 ms, 1 MB reaches three replicas in about 80 ms; a client splitting its own link three ways would need about 240 ms.

```mermaid
sequenceDiagram
    participant C as Client
    participant M as Master
    participant S1 as Secondary A
    participant P as Primary
    participant S2 as Secondary B

    C->>M: 1. Who holds the lease for this chunk?
    M-->>C: 2. Primary + secondary locations (cached by client)

    Note over C,S2: Data flow: pipelined along a chain of replicas, held in LRU buffers
    C->>S1: 3. Push data to the closest replica
    S1->>P: 3. Forward data
    P->>S2: 3. Forward data

    Note over C,S2: Control flow: serialized through the primary
    C->>P: 4. Write request identifying the pushed data
    Note over P: Assigns consecutive serial<br/>numbers, applies locally
    P->>S1: 5. Forward write in serial order
    P->>S2: 5. Forward write in serial order
    S1-->>P: 6. Ack
    S2-->>P: 6. Ack
    P-->>C: 7. Reply (any replica error ⇒ region inconsistent, client retries)
```

### Record append

In a record append the client supplies only the data, pushed to the replicas of the file's last chunk; GFS chooses the offset and returns it. If the record would overflow the chunk, the primary pads the chunk to 64 MB on all replicas and tells the client to retry on the next chunk; records are limited to a quarter of the chunk size to bound this padding. Otherwise the primary appends at its end of chunk and tells the secondaries to write at exactly that offset.

A failed append is retried, so replicas need not be bytewise identical. If appending record $r$ succeeds at the primary and secondary A but fails at B, the retry writes $r$ at a new offset on all three. The primary and A now hold $r$ twice, and B holds an inconsistent region followed by one copy. GFS guarantees only that each record is written at least once as an atomic unit, at the same offset on every replica, hence the inconsistent regions between defined records.

## Related notes

- [[systems/distributed-systems/case-studies/bigtable|Bigtable]]
- [[systems/distributed-systems/replication-and-consistency/primary-backup|primary-backup replication]]
- [[systems/distributed-systems/foundations/failure-detectors-leases-leader-election|Failure detectors, leases, and leader election]]
- [[systems/distributed-systems/replication-and-consistency/consistency|Distributed systems consistency models]]
- [[systems/operating-systems/storage-and-file-systems/file-systems|File Systems]]
- [[systems/operating-systems/storage-and-file-systems/11-file-systems-overview|File Systems, Introduction and Overview]]
