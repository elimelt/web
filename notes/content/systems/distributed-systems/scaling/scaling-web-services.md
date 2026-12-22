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
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: How a web service scales by adding servers, starting from stateless frontends over a storage tier and adding look-aside caches, edge data centers and service oriented architectures.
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

When a frontend server of a web service crashes, its clients retry on another frontend and nothing is lost, provided the frontend kept no state of its own. Horizontal scaling, adding servers to a tier to add capacity, rests on that property. Stateless frontend servers can be added or replaced freely, and all the state that must survive a crash lives on stateful storage servers in a tier of its own.

## Two-tier architecture

The two-tier design separates a pool of frontend servers, which run the client-facing application code, from a scaled-out storage backend. The frontends are stateless in the sense of REST. Each request carries all the information needed to process it, and no session state is kept in frontend memory ([Fielding 2000, §5.1.3](https://www.ics.uci.edu/~fielding/pubs/dissertation/rest_arch_style.htm)). Any frontend can therefore serve any request.

The storage servers form a distributed system of their own, built for availability and fault tolerance with protocols such as [[systems/distributed-systems/replication-and-consistency/primary-backup|primary/backup]] or [[systems/distributed-systems/consensus-and-commit/paxos-intro|Paxos]].

## Routing requests between tiers

A load balancer maps each client connection to a frontend, for example with `hash(clientIP, clientPort) -> frontendServerIP`. Every packet of one TCP connection then reaches the same frontend. Each frontend sends a query to the storage server that holds its data, `hash(key) -> storageServerIP`, where the key identifies the data the query touches.

Both mappings should adapt automatically when servers are added. The naive mapping `hash(key) mod n` moves most keys when `n` changes. Going from 4 to 5 storage servers, a key stays put only if its hash leaves the same remainder mod 4 and mod 5. That holds for 4 of every 20 hash values, so 80% of keys move. [[systems/distributed-systems/scaling/sharding#Consistent hashing|Consistent hashing]] moves only the new server's share, 20%.

## Three-tier architecture: look-aside caching

A three-tier architecture adds cache servers that answer reads before they reach storage. A frontend sends each read to the cache first. On a miss it reads from storage and writes the retrieved data into the cache. On a write, the frontend updates storage and then deletes the key from the cache. In this pattern, look-aside caching, Facebook's memcache deletes the key instead of setting the new value, because deletes are idempotent ([Nishtala et al. 2013, §2](https://pdos.csail.mit.edu/6.824/papers/memcache-fb.pdf)).

```mermaid
flowchart TD
    C[Clients] --> LB["Load balancer<br/>hash(clientIP, clientPort)"]
    LB --> FE["Stateless frontend pool"]
    FE -->|1: read from cache| CACHE[Cache tier]
    FE -->|2: on miss, read storage| STORE[("Storage tier<br/>primary/backup or Paxos")]
    FE -->|3: fill cache| CACHE
```

The delete alone does not keep the cache consistent. Suppose a frontend misses, reads the old value and stalls. Meanwhile another frontend updates storage and deletes the key. When the first frontend resumes and fills the cache, the old value is cached again. Nishtala et al. call this a stale set and prevent it with leases. A miss returns a token, a delete invalidates it, and the cache rejects a fill whose token is invalid (§3.2.1). [[systems/distributed-systems/replication-and-consistency/distributed-cache-coherence|Distributed cache coherence]] describes caches with stronger guarantees.

The cache tier has to scale as well. Cache servers need not be 1:1 with frontend or storage servers. They should handle the load of the frontends they serve and answer with lower latency than the storage layer they shield.

Storage receives only the misses, so its load is sensitive to the hit rate. At 100,000 reads per second, a 99% hit rate sends 1,000 reads per second to storage, and a 95% hit rate sends 5,000.

> [!note]- Read-through caches
> Caching can be arranged in other ways. In a read-through cache, the cache fetches values from storage itself, transparently to the frontend, so that application code never handles misses. That design couples the cache tightly to the storage server, so that all queries pass through the caching layer and the two services are harder to design independently.

## Edge data centers

Edge computing moves data processing closer to the client, because users are spread across the globe and network distance adds latency. Light in fiber travels about 200 km per millisecond, so a round trip to a data center 8,000 km away takes at least 80 ms. A new HTTPS connection spends one round trip on the TCP handshake and one on TLS 1.3 before the request is sent. The first response therefore takes at least 240 ms.

Now place an edge server 10 ms away. It terminates the connection and forwards the request to the core over a connection that is already open. The first response then takes about 20 + 10 + 80 = 110 ms, or 30 ms on a cache hit at the edge.

Large applications place **edge data centers** near users, often hosting only the frontend and cache layers. Static content can be pushed to the edge before anyone requests it, as in a [[systems/networks/5-application/CDNs|CDN]]. **Core data centers** host the frontend, cache and storage layers, replicated across sites for disaster tolerance.

## Service oriented architecture

In a service oriented architecture, each team exposes its data and functionality through an external interface, and all communication happens through network calls. Each service runs as a standalone product with its own service level agreement to its clients. A service designed this way treats its callers and the network as untrusted.

### Microservices

A microservice architecture organizes a complex application as a large number of services that communicate through [[systems/distributed-systems/foundations/RPC|RPC]]. A stateless service scales by adding instances behind a load balancer. A stateful one replicates its own storage with primary/backup or Paxos. Components can then be developed and scaled independently.

One user request becomes many RPCs, and the slowest of its parallel calls sets the response time. Suppose a request waits on 100 calls, each of which independently takes over a second 1% of the time. Then $1 - 0.99^{100} \approx 63\%$ of requests take over a second ([Dean and Barroso 2013](https://cacm.acm.org/research/the-tail-at-scale/); see [[systems/performance/tail-latency-percentiles#Fan-out amplification|fan-out amplification]]).

## Related notes

- [[systems/distributed-systems/scaling/load-balancing|load balancing]]
- [[systems/distributed-systems/scaling/sharding|sharding]]
- [[systems/distributed-systems/replication-and-consistency/distributed-cache-coherence|distributed caching]]
