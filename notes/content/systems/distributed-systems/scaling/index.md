---
title: Scaling Services
category: Distributed Systems
tags:
  - distributed systems
  - sharding
  - load balancing
  - web services
date: 2026-12-06
updated: 2026-12-07
status: evergreen
description: "Index of the notes on spreading a service over many machines: load balancing, sharding, and the architectures used to scale web services."
---

A service scales horizontally when adding servers to a tier adds capacity. Two placement problems follow. Load balancing assigns each request to a server, and sharding assigns each key of the data to a server and determines which keys move when servers join or leave or when load shifts. [[systems/distributed-systems/scaling/scaling-web-services|Scaling web services]] places both in the sequence of architectures used for web services, from stateless frontends over a storage tier to look-aside caches, edge data centers and service-oriented designs.

The architecture note is descriptive and gives the context for the other two. Load balancing and sharding are measurement notes: one runs dispatch policies on a real HTTP balancer, and the other replays a Twitter cache trace.

## Architecture

- [[systems/distributed-systems/scaling/scaling-web-services|Scaling Web Services with Distributed Architectures]]: stateless two-tier designs, routing requests between tiers, look-aside caching, edge data centers, and service-oriented architectures and microservices.

## Placing requests and data

- [[systems/distributed-systems/scaling/load-balancing|Load Balancing]]: balls into bins and the effect of a second random choice, four dispatch policies on a real HTTP balancer, why stale load information makes join-the-shortest-queue herd, and hot keys.
- [[systems/distributed-systems/scaling/sharding|Sharding]]: hash mod n, consistent hashing and virtual nodes, indirection tables, hot keys and range sharding, with measurements on a Twitter cache trace.

## Related sections

- [[systems/distributed-systems/replication-and-consistency/index|Replication and consistency]] for keeping each shard's copies in agreement
- [[systems/distributed-systems/case-studies/index|Distributed storage case studies]], where Dynamo combines consistent hashing with replication
