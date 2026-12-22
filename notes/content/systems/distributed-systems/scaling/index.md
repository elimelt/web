---
title: Scaling Services
category: Distributed Systems
tags:
  - distributed systems
  - sharding
  - load balancing
  - web services
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Index of the notes on spreading a service over many machines: load balancing, sharding, and the architectures used to scale web services."
authors:
  - elimelt
  - claude-opus-5-5
---

Once a service scales horizontally, by adding servers to a tier, every request needs a server and every key of the data needs a server that stores it. Load balancing assigns each request to a server. Sharding assigns each key to a server and determines which keys move when servers join or leave or when load shifts.

Both problems sit within the sequence of architectures used for web services, from stateless frontends over a storage tier to look-aside caches, edge data centers and service-oriented designs ([[systems/distributed-systems/scaling/scaling-web-services|scaling web services]]). Dispatch policies for load balancing were measured on a real HTTP balancer, and sharding schemes on a replayed Twitter cache trace.

## Architecture

- [[systems/distributed-systems/scaling/scaling-web-services|Scaling Web Services with Distributed Architectures]]: stateless two-tier designs, routing requests between tiers, look-aside caching, edge data centers, and service-oriented architectures and microservices.

## Placing requests and data

- [[systems/distributed-systems/scaling/load-balancing|Load Balancing]]: balls into bins and the effect of a second random choice, four dispatch policies on a real HTTP balancer, why stale load information makes join-the-shortest-queue herd, and hot keys.
- [[systems/distributed-systems/scaling/sharding|Sharding]]: hash mod n, consistent hashing and virtual nodes, indirection tables, hot keys and range sharding, with measurements on a Twitter cache trace.

## Related sections

- [[systems/distributed-systems/replication-and-consistency/index|Replication and consistency]] for keeping each shard's copies in agreement
- [[systems/distributed-systems/case-studies/index|Distributed storage case studies]], where Dynamo combines consistent hashing with replication
