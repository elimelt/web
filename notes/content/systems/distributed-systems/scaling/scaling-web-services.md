---
title: Scaling Web Services with Distributed Architectures
aliases:
  - distributed-systems/scaling-web-services
  - systems/distributed-systems/scaling-web-services
category: Distributed Systems
tags:
  - distributed-systems
  - two-tier-architecture
  - load-balancing
  - caching
  - edge-computing
  - microservices
date: 2024-04-26
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: The sequence of designs for scaling a web service, from stateless two-tier designs through look-aside caching to edge data centers and service oriented architectures.
sources:
  - title: "Fielding (2000), Architectural Styles and the Design of Network-based Software Architectures, Chapter 5: REST"
    url: https://www.ics.uci.edu/~fielding/pubs/dissertation/rest_arch_style.htm
    type: paper
  - title: "Nishtala et al. (2013), Scaling Memcache at Facebook, NSDI"
    url: https://pdos.csail.mit.edu/6.824/papers/memcache-fb.pdf
    type: paper
  - title: "Dean and Barroso (2013), The Tail at Scale, CACM"
    url: https://cacm.acm.org/research/the-tail-at-scale/
    type: paper
---

A web service scales horizontally when its capacity can be increased by adding servers to a tier. Horizontal scaling rests on the separation of stateless frontend servers, which can be added or replaced freely, from stateful storage servers, which hold all state that must survive a crash. Requests are routed within each tier by hashing, and later designs add a caching tier, move work toward the edge of the network, or divide the application into services.

## Two-tier architecture

The two-tier design separates a pool of frontend servers, which run the client-facing application code, from a scaled-out storage backend. The frontends are stateless in the sense of REST: each request carries all the information needed to process it, and no session state is kept in frontend memory ([Fielding 2000, §5.1.3](https://www.ics.uci.edu/~fielding/pubs/dissertation/rest_arch_style.htm)). Any frontend can therefore serve any request. A frontend crash loses no state; clients retry on another frontend.

The storage servers run as a carefully designed distributed system, often using [[systems/distributed-systems/replication-and-consistency/primary-backup|primary/backup]] or [[systems/distributed-systems/consensus-and-commit/paxos-intro|Paxos]] for availability and fault tolerance. Any state that must survive crashes belongs in the backend.

## Routing requests between tiers

Two mappings connect the tiers. A load balancer maps each client connection to a frontend, for example with `hash(clientIP, clientPort) -> frontendServerIP`, which keeps every packet of one TCP connection on the same frontend. Each frontend then sends a query to the storage server that holds its data, `hash(key) -> storageServerIP`, where the key identifies the data the query touches.

Both mappings should adapt automatically when servers are added. The naive mapping `hash(key) mod n` moves most keys when `n` changes. Going from 4 to 5 storage servers, a key stays put only if its hash leaves the same remainder mod 4 and mod 5, which holds for 4 of every 20 hash values, so 80% of keys move. [[systems/distributed-systems/scaling/sharding#Consistent hashing|Consistent hashing]] moves only the new server's share, 20%.

## Three-tier architecture: look-aside caching

A three-tier architecture adds a set of cache servers that answer reads before they reach storage. A frontend sends each read to the cache first, falls back to storage on a miss, and then writes the retrieved data into the cache. On a write, the frontend updates storage and then deletes the key from the cache. This pattern is look-aside caching. Facebook's memcache deletes instead of setting the new value because deletes are idempotent ([Nishtala et al. 2013, §2](https://pdos.csail.mit.edu/6.824/papers/memcache-fb.pdf)).

```mermaid
flowchart TD
    C[Clients] --> LB["Load balancer<br/>hash(clientIP, clientPort)"]
    LB --> FE["Stateless frontend pool"]
    FE -->|1: read from cache| CACHE[Cache tier]
    FE -->|2: on miss, read storage| STORE[("Storage tier<br/>primary/backup or Paxos")]
    FE -->|3: fill cache| CACHE
```

The delete alone does not keep the cache consistent. A frontend can miss, read the old value, stall, and fill the cache after another frontend has updated storage and deleted the key, leaving the old value cached. Nishtala et al. call this a stale set and prevent it with leases: a miss returns a token, a delete invalidates it, and the cache rejects a fill with an invalid token (§3.2.1). Caches with stronger guarantees are covered in [[systems/distributed-systems/replication-and-consistency/distributed-cache-coherence|distributed cache coherence]].

The cache tier has to scale too. Cache servers need not be 1:1 with frontend or storage servers, but they should handle the load of the frontends they serve, and they should answer with lower latency than the storage layer they shield. Storage receives only the misses, so its load is sensitive to the hit rate: at 100,000 reads per second, a 99% hit rate sends 1,000 reads per second to storage, and a 95% hit rate sends 5,000.

> [!note]- Read-through caches
> Caching can be arranged in other ways. In a read-through cache, the cache fetches values from storage itself, transparently to the frontend, so that application code never handles misses. That design couples the cache tightly to the storage server, so that all queries pass through the caching layer and the two services are harder to design independently.

## Edge data centers

Edge computing moves data processing closer to the client. Users are distributed globally, and network distance adds latency: light in fiber travels about 200 km per millisecond, so a round trip to a data center 8,000 km away takes at least 80 ms. A new HTTPS connection spends one round trip on the TCP handshake and one on TLS 1.3 before the request is sent, so the first response takes at least 240 ms. An edge server 10 ms away that terminates the connection and forwards the request over an open connection to the core cuts this to about 20 + 10 + 80 = 110 ms, or 30 ms on a cache hit.

Large applications place **edge data centers** near users, often hosting only the frontend and cache layers. Static content can be pushed to the edge before anyone requests it, as in a [[systems/networks/5-application/CDNs|CDN]]. **Core data centers** host frontend, cache, and storage layers, replicated across sites for disaster tolerance.

## Service oriented architecture

Each team exposes its data and functionality through an external interface, and all communication happens through network calls. Each service runs as a standalone product with its own service level agreement to its clients. A service designed this way treats its callers and the network as untrusted.

### Microservices

A microservice architecture organizes a complex application as a large number of services communicating through [[systems/distributed-systems/foundations/RPC|RPC]]. A stateless service scales by adding instances behind a load balancer, and a stateful one replicates its own storage with primary/backup or Paxos. Components can then be developed and scaled independently.

One user request becomes many RPCs, and the slowest of its parallel calls sets the response time. If a request waits on 100 calls that each independently take over a second 1% of the time, $1 - 0.99^{100} \approx 63\%$ of requests take over a second ([Dean and Barroso 2013](https://cacm.acm.org/research/the-tail-at-scale/); see [[systems/performance/tail-latency-percentiles#Fan-out amplification|fan-out amplification]]).

## Related notes

- [[systems/distributed-systems/scaling/load-balancing|load balancing]]
- [[systems/distributed-systems/scaling/sharding|sharding]]
- [[systems/distributed-systems/replication-and-consistency/distributed-cache-coherence|distributed caching]]
