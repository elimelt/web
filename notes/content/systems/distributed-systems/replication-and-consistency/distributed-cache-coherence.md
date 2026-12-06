---
title: Distributed Cache Coherence
aliases:
  - distributed-systems/distributed-cache-coherence
  - systems/distributed-systems/distributed-cache-coherence
category: Distributed Systems
tags:
  - cache coherence
  - consistency-models
  - distributed-systems
  - leases
date: 2024-05-17
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Linearizable caching with leases, the scaling limits of that approach, and the weaker consistency that NFS and DNS provide for cached data.
sources:
  - title: "Leases: An Efficient Fault-Tolerant Mechanism for Distributed File Cache Consistency"
    url: https://dl.acm.org/doi/10.1145/74851.74870
    type: paper
  - title: Design and Implementation of the Sun Network Filesystem (Sandberg et al., 1985)
    url: https://pdos.csail.mit.edu/archive/6.824-2005/papers/sandberg-nfs.pdf
    type: paper
  - title: "RFC 7530: Network File System (NFS) Version 4 Protocol"
    url: https://www.rfc-editor.org/rfc/rfc7530
    type: spec
  - title: Computer systems lecture notes
    type: lecture
---

**Cache coherence** is the property that every node holding a copy of mutable data sees the same view of that data. When linearizability is required, any duplication of mutable data across nodes must be kept coherent.

Leases provide linearizable caching. Their costs explain why many large systems, including NFS, DNS and much of the web, provide weaker consistency for cached data.

## Distributed caching with leases

A **lease** ([Gray and Cheriton 1989](https://dl.acm.org/doi/10.1145/74851.74870)) is a time-limited grant of a right, here the right to cache some data.

The time limit makes leases fault tolerant. If a node holding a lease fails, the other nodes wait for the lease to expire. A live holder can renew its lease and keep caching. Expiry needs no message, only clocks with [[systems/distributed-systems/foundations/failure-detectors-leases-leader-election#Leases|bounded drift]], so that the holder stops using a lease before the server reclaims it.

### Cache reads

1. A cache obtains a lease along with the data.
2. No node can modify the data until the lease expires or is revoked, so the server must track who holds which data and until when.
3. Once the lease expires, the value can change. Nothing is cached at that point, so the only copy is at the server, and subsequent caches fetch the new data.

This is linearizable and fault tolerant, since a failed holder's lease eventually expires on its own. It scales poorly, because the server holds state for every cached item.

Clients can cache values too. The server forwards the lease along with the data to the client.

### Cache updates

Linearizability requires exactly one copy of the data while it is being updated. Leases allow the server to return to a single copy whether or not the caches are available. The naive update path waits for every outstanding lease to time out before each write.

The optimized path uses callbacks, avoiding the wait when nothing has failed. On receiving an update for a cached value, the server sends an invalidation to every node holding a copy, waits for all of them to respond or for their leases to expire, then applies the update. While a write waits, the server grants no new leases on the item, so readers cannot starve it.

```mermaid
sequenceDiagram
    participant W as Writer
    participant S as Server
    participant C1 as Cache 1
    participant C2 as Cache 2 (failed)

    W->>S: Update x
    S->>C1: Invalidate x
    S->>C2: Invalidate x
    C1-->>S: Ack
    Note over S,C2: No response, server waits for C2's lease to expire
    Note over S: Single copy remains, apply update
    S-->>W: OK
```

### Lease terms

A longer term means fewer renewals, but a write that finds an unreachable holder waits longer. On V system file traces, Gray and Cheriton found that a 10 s term cut consistency traffic to 10% of that with a zero term and brought server load within 5% of an infinite term. A heavily write-shared file can be given a zero term, disabling caching for it.

One term for all leases keeps less state at the server and bounds the wait to reclaim every lease. Varied terms stagger renewals, so they do not all arrive at once.

## Weaknesses of linearizable caches

- Server state grows linearly with the number of cached items.
- During an update no node can read the item, and a failed cache extends that interval to the full lease term.
- More copies means more chances that some holder is down. If each of $N$ holders is independently unreachable with probability $p$, a write waits a full term with probability $1 - (1 - p)^N$. With $p = 0.001$, that is 1% for 10 holders and 63% for 1000.

## Caching widely shared data

For widely shared data, snapshot-read consistency, under which reads may return stale data, is often acceptable, and much of the web operates this way. A common arrangement is many read-only caches and a single writable copy, with updates propagating from the writable copy out to the caches.

## Examples

### Sun Network File System (NFS)

NFS is a protocol for accessing a remote shared file system that appears as a local directory (via mount in Unix). File operations become RPCs to a remote server, but versions 2 and 3 have no open or close RPC: each read or write names a file handle and a byte offset, so the server keeps no per-client state and every operation is idempotent ([Sandberg et al. 1985](https://pdos.csail.mit.edu/archive/6.824-2005/papers/sandberg-nfs.pdf)).

The stateless server simplifies failure handling. If the server crashes, a client waits for it to reboot and resends the request, with at-least-once RPC semantics, no callbacks, and no error handling needed in client applications.

Clients locally cache file data and attributes, and the caches are eventually consistent:

- Cached attributes have a TTL, and cached data is revalidated against their modification time. The Sun client used 3 s for files and 30 s for directories; Linux defaults to 3 to 60 s and 30 to 60 s ([nfs(5)](https://man7.org/linux/man-pages/man5/nfs.5.html)).
- Writes are buffered at the client and flushed when the file is closed. Linux also revalidates attributes on open, so a file opened after another client closes it shows that client's writes (close-to-open consistency).

This design performs well when files are not shared, for example when each user works in a separate directory. Concurrent sharing through NFS can serve stale data within the TTL window. NFS version 4 ([RFC 7530](https://www.rfc-editor.org/rfc/rfc7530)) is stateful: it adds OPEN and CLOSE and can grant a client a lease-based **delegation** on a file, recalled by callback on a conflicting access as in [[#Cache updates]].

### Domain Name System (DNS)

DNS translates domain names to IP addresses. Servers are stateless, with at-least-once semantics for fetching records. Resolution is hierarchical so that each domain manages its own names. A resolver asks a root server for `www.google.com`, which refers it to the `com` servers, which refer it to the `google.com` servers.

DNS is eventually consistent. Resolvers cache answers and referrals, updates go directly to the domain's authoritative name server, and clients discover changes only after the cached TTL expires. Domain owners set TTLs, which vary widely, up to $2^{31} - 1$ seconds ([RFC 2181](https://www.rfc-editor.org/rfc/rfc2181)). CDN records typically use short TTLs so traffic can move quickly when a server fails.

## Caching terminology

- **Write through**: the cache holds read-only data. Writes go to the store, and the store revokes outstanding copies. Exploits locality for reads.
- **Write back**: the cache holds read-write data, so updates happen client side too. The cache writes locally and asks the store to revoke other copies. Exploits locality for reads and writes.

### Write back cache coherence

On a write:

- Send invalidations to all caches
- Each cache invalidates and responds, possibly with updated data
- Wait for all invalidations, then return

Reads proceed whenever a local copy exists. The server must order concurrent requests to avoid deadlock.

Write back caching creates a durability problem, since a cache failure can lose writes that have not reached the store. Two remedies are available.

- Periodic distributed checkpoints, restarting from the last checkpoint if any cache fails. Appropriate for long-running background computations.
- Send a log of changes to replicated storage. If a cache fails, read its log back from storage. This is how a backup takes over from a failed primary in [[systems/distributed-systems/replication-and-consistency/primary-backup|primary-backup replication]], by replaying the log.

## Related notes

- [[systems/distributed-systems/replication-and-consistency/consistency|consistency]]
- [[systems/distributed-systems/replication-and-consistency/primary-backup|primary-backup replication]]
- [[hardware/computer-architecture/multiprocessors-cache-coherence|Multiprocessor cache coherence]]
- [[systems/research/networking/development-of-the-dns|Development of the Domain Name System]]
- [[systems/networks/5-application/DNS|Domain Name System (DNS)]]
- [[systems/performance/microbenchmarks/false_sharing|False Sharing Benchmarks]]
- [[systems/research/design-principles/hints-for-computer-system-design|Hints for Computer System Design]]
- [[systems/databases/distributed-data/preface|Scalable Distributed Data Systems]]
