---
title: Bigtable, A Distributed Storage System for Structured Data
aliases:
  - distributed-systems/bigtable
  - systems/distributed-systems/bigtable
category: Distributed Systems
tags:
  - bigtable
  - distributed-storage
  - google
  - paper-notes
date: 2024-05-17
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Paper notes on Bigtable (OSDI 2006) covering its data model, tablet architecture, use of GFS and Chubby, and the refinements that make reads and recovery fast.
sources:
  - title: "Bigtable: A Distributed Storage System for Structured Data (OSDI 2006)"
    url: https://static.googleusercontent.com/media/research.google.com/en//archive/bigtable-osdi06.pdf
    type: paper
---

The [Bigtable paper](https://static.googleusercontent.com/media/research.google.com/en//archive/bigtable-osdi06.pdf) (OSDI 2006) describes Google's distributed storage system for structured data. It treats the data model, the location and assignment of tablets, and a set of implementation refinements, several of which reappear in later storage systems.

## Problem

Google needed one storage system for workloads as different as throughput-oriented batch jobs and latency-sensitive products (Personalized Search, Google Earth, Google Analytics, as of 2006), scaling to petabytes across thousands of commodity machines. Bigtable gives up the full relational model for a simpler one in which clients control data layout and format.

## Main idea

Bigtable is a sparse, distributed, persistent, multi-dimensional sorted map. The map is indexed by a row key, a column key, and a timestamp. The value of each cell is an uninterpreted array of bytes:

```text
(row:string, column:string, time:int64) -> string
```

Because the system sorts by row key, schema design directly controls locality, and schema parameters let clients choose whether data is served from memory or from disk.

### Rows

Row keys are arbitrary strings up to 64KB (10 to 100 bytes is typical). Every read or write of a single row is atomic, however many columns it touches.

Data is kept in lexicographic order by row key. The row range of a table is dynamically partitioned into *tablets*, the unit of distribution and load balancing, so a scan of a short row range touches few machines. The paper's example keys webpages by reversed hostname (`com.google.maps/index.html`), so pages from one domain sit adjacent.

### Column families

Column keys are grouped into sets called column *families*, written as `<family>:<qualifier>`. The family name must be printable; the qualifier may be any string. A family must be created before data is stored under it. A table can have an unbounded number of columns, but families should be few (hundreds at most) and rarely change, since access control and disk and memory accounting are done per family.

### Timestamps

Each cell holds multiple versions indexed by a 64-bit timestamp, either assigned by the client (which must then keep them unique) or set by Bigtable to real time in microseconds. Versions are stored newest first.

Garbage collection of old versions is configured per family: keep the last $n$ versions, or keep only versions written recently enough (for example, in the last seven days).

**Extension (not in the paper).** A garbage-collection rule could retain progressively sparser snapshots as records age, similar in spirit to level tiering in an LSM tree.

## API

The API covers reads, writes and deletes of cells and rows, scans over row ranges, and creation of tables and column families and changes to their metadata, such as access control. Transactions are limited to a single row (atomic read-modify-write); writes across rows can only be batched by the client. Cells can serve as integer counters, client-supplied Sawzall scripts can run inside the servers (reading and filtering, not writing back), and tables can be MapReduce inputs and outputs.

## Building blocks

Bigtable stores log and data files in [[systems/distributed-systems/case-studies/google-file-system|GFS]]. On-disk data uses the [[systems/databases/foundations/ch3-storage-and-retrieval#SSTables and LSM-trees|SSTable]] format, a persistent, ordered, immutable map from byte-string keys to byte-string values. It is a sequence of blocks (64KB by default) followed by a block index, which is loaded into memory when the SSTable is opened, so a lookup costs one binary search in memory and one disk seek. An SSTable can also be mapped entirely into memory.

Bigtable also depends on *Chubby*, Google's lock service: five replicas kept consistent with [[systems/distributed-systems/consensus-and-commit/paxos-made-simple|Paxos]], live while a majority can communicate, providing locks and small files. Bigtable uses it to:

- Ensure at most one active master
- Store the bootstrap location of Bigtable data
- Discover tablet servers and finalize their deaths
- Store schema information and access control lists

## Mechanism

The implementation has three components: a client library, one master, and many tablet servers. The master assigns tablets to tablet servers, detects added and expired servers, balances load, garbage-collects GFS files, and handles schema changes. Each tablet server serves 10 to 1000 tablets and splits those that grow too large. Clients locate tablets without the master and send data to tablet servers directly, so one master does not bottleneck the cluster.

```mermaid
flowchart TD
    C[Client library] -->|reads and writes| TS1[Tablet server]
    C -->|reads and writes| TS2[Tablet server]
    C -.->|rarely| M[Master]
    M -->|tablet load requests| TS1
    M -->|tablet load requests| TS2
    M <-->|master lock, servers directory| CH[Chubby]
    TS1 <-->|exclusive server lock| CH
    TS2 <-->|exclusive server lock| CH
    TS1 -->|commit logs and SSTables| G[(GFS)]
    TS2 -->|commit logs and SSTables| G
```

A table starts as one tablet and splits automatically as it grows, to about 100 to 200 MB per tablet by default.

### Tablet location

Tablet locations live in a three-level hierarchy that behaves like a B+ tree. A Chubby file stores the location of the *root tablet*. The root tablet is the first tablet of a special `METADATA` table and is never split, so the hierarchy has at most three levels. The root tablet holds the locations of the other `METADATA` tablets, whose rows each hold the location of one user tablet, keyed by its table identifier and end row.

The capacity follows from two sizes in the paper. A `METADATA` row is about 1KB, and `METADATA` tablets are limited to 128 MB, so each holds about $2^{27} / 2^{10} = 2^{17}$ rows. The root tablet indexes $2^{17}$ `METADATA` tablets, each of which indexes $2^{17}$ user tablets, giving $2^{34}$ tablets. At 128 MB ($2^{27}$ bytes) per user tablet that is $2^{61}$ bytes, or 2 EiB.

The client library caches tablet locations and walks up the hierarchy when an entry is missing or wrong. With an empty cache a lookup takes three network round trips, one of them a Chubby read; with a stale cache it can take six, because stale entries are discovered only on a miss. The library prefetches several `METADATA` entries per read.

### Tablet assignment

Each tablet is assigned to one tablet server at a time. When a tablet is unassigned and a server has room, the master sends that server a *tablet load* request.

Chubby tracks tablet server liveness. On startup a tablet server takes an exclusive lock on a uniquely named file in a *servers* directory, which the master monitors. A server that loses its lock (say, through a network partition) stops serving and tries to reacquire it while the file exists; if the file is gone, the server kills itself.

The master periodically asks each server about its lock. If a server reports losing it, or is unreachable for several attempts, the master tries to take the lock on that server's file itself. Success shows that Chubby is live and the server is dead or cut off, so the master deletes the file, which guarantees the server never serves again, and marks its tablets unassigned.

A starting master takes the unique *master* lock in Chubby, scans the servers directory to find live servers, asks each which tablets it serves, and scans `METADATA` to mark every other tablet unassigned.

The set of tablets changes only on table creation or deletion, and on tablet splits and merges. The master initiates all of these except splits, which the tablet server commits by writing the new tablet's entry to `METADATA` and then notifying the master.

The master kills itself if its Chubby session expires. Tablet assignments survive, since the next master reconstructs them.

> [!warning] Chubby availability bounds Bigtable availability
> Both servers and master kill themselves when they lose Chubby, so if Chubby is unreachable for long, Bigtable is unavailable. Across 14 clusters using 11 Chubby instances, the paper measured an average of 0.0047% of Bigtable server hours with some data unavailable because of Chubby (0.0326% in the worst cluster).

### Tablet serving

Persistent tablet state lives in GFS. Updates go to a *commit log* of redo records; recent updates sit in an in-memory *memtable*, older ones in a sequence of SSTables.

A write is checked against a list of permitted writers in a Chubby file (almost always a client-cache hit), appended to the commit log with group commit, then inserted into the memtable. A read is checked the same way and answered from a merged view of the memtable and SSTables, which are all sorted, so the merge is cheap.

```mermaid
flowchart LR
    W[Write] --> AC1[Auth check via Chubby]
    AC1 --> CL[Commit log in GFS, group commit]
    CL --> MT[Memtable, in memory]
    MT -->|minor compaction| SST[SSTables in GFS]
    R[Read] --> AC2[Auth check via Chubby]
    AC2 --> MV[Merged view]
    MT --> MV
    SST --> MV
```

To recover a tablet, a server reads its `METADATA` entry, which lists the SSTables and *redo points* (commit log positions), loads the SSTable indexes, and rebuilds the memtable by replaying updates after the redo points.

### Compactions

When the memtable reaches a threshold it is frozen and written to GFS as an SSTable. This *minor compaction* bounds memory use and the log replayed during recovery.

Each minor compaction adds an SSTable that reads must merge, so a background *merging compaction* periodically combines a few SSTables and the memtable into one; its output may carry deletion entries that mask data in older SSTables. A *major compaction* rewrites all of a tablet's SSTables into one with no deletion entries or deleted data, so deleted data leaves the system in bounded time.

## Refinements

### Locality groups

Clients can group column families into a *locality group* with its own SSTables, so families not read together, such as Webtable's page metadata and page contents, do not scan each other's data. Tuning such as in-memory serving is per locality group; `METADATA` keeps its location family in memory.

### Compression

Compression is chosen per locality group and applied per SSTable block, so a small read decompresses one block. Many clients use two passes: Bentley and McIlroy's scheme for long common strings across a large window, then a fast pass for repetitions within 16 KB. It encodes at 100 to 200 MB/s and decodes at 400 to 1000 MB/s. On Webtable page contents it reached 10-to-1, against 3-to-1 or 4-to-1 for Gzip on HTML, because reversed-hostname keys put similar pages from one host next to each other.

### Caching for read performance

Tablet servers keep a *scan cache* of key-value pairs returned by the SSTable layer, for repeated reads of the same data, and a *block cache* of SSTable blocks read from GFS, for reads near recent ones (sequential scans, other columns of a hot row).

### Bloom filters

A read may have to consult every SSTable of a tablet. Clients can request in-memory [[algorithms/probabilistic/bloom-filters|Bloom filters]] for a locality group's SSTables; each answers whether an SSTable might hold a given row and column, so most lookups for nonexistent data skip disk.

### Commit log implementation

Each tablet server writes one commit log shared by all its tablets, which avoids many concurrent GFS files and makes group commit more effective. It complicates recovery: if a dead server's tablets went to 100 servers, each would read the whole log. Instead the master has the log sorted by `(table, row name, log sequence number)` first, in 64 MB segments on different servers, so each tablet's entries are contiguous.

To ride out GFS latency spikes, each server has two log-writing threads with separate files, one active at a time, and switches when the active one is slow. Sequence numbers let recovery drop entries written to both.

### Speeding up tablet recovery

Before the master moves a tablet, the source server does a minor compaction, stops serving the tablet, then does a second, usually very fast, minor compaction for updates that arrived during the first. The target server then loads the tablet with no log replay.

### Exploiting immutability

SSTables are immutable, so reading them needs no synchronization; the memtable, the only mutable structure, makes each row copy-on-write. Permanent deletion becomes mark-and-sweep of obsolete SSTables by the master, with the SSTables listed in `METADATA` as roots. Splits are fast because child tablets share the parent's SSTables.

## Evidence

From 1 to 500 tablet servers, aggregate throughput in the paper's benchmarks grows by more than 100x, and random reads from memory by almost 300x, but per-server throughput drops sharply from 1 to 50 servers, which the paper attributes to load imbalance (rebalancing is throttled). Random reads from disk scale worst, about 100x for 500x the servers, because each 1000-byte read moves a full 64KB block over the network, which saturates shared 1 Gbit/s links.

## Applications

### Google Analytics

The raw click table (about 200 TB) has a row per end-user session, keyed by site name and session start time, so a site's sessions are contiguous and in time order. A summary table (about 20 TB) holds per-site summaries computed periodically by [[ml/recommender-systems/intro-mapreduce-spark|MapReduce]] over it. They compress to 14% and 29% of their original sizes.

### Google Earth

The imagery preprocessing table holds about 70 TB with compression off, since the images are already compressed; each row is a geographic segment, named so adjacent segments sit together. The serving index table is small (about 500 GB) but takes tens of thousands of queries per second per datacenter, so it spans hundreds of tablet servers with in-memory column families.

## Related notes

- [[systems/distributed-systems/case-studies/google-file-system|Google File System]]
- [[systems/distributed-systems/scaling/sharding|sharding]]
- [[systems/distributed-systems/foundations/failure-detectors-leases-leader-election|failure detectors, leases and leader election]]
- [[systems/databases/foundations/ch3-storage-and-retrieval|Storage and Retrieval Techniques]]
- [[ml/recommender-systems/intro-mapreduce-spark|Distributed Computing for Data Mining]]
