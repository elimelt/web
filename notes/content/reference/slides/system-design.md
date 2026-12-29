---
title: Patterns for Scalability and Reliability in Systems
aliases:
  - slides/system-design
category: Software Engineering
tags:
  - system-design
  - interview-prep
date: 2025-03-05
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
description: Slides on load balancing, caching, sharding, queueing and replication, with rough capacity limits for databases, networks and single hosts.
sources:
  - original slide deck
---

The patterns start from a client, one server and one database. Load balancing, caching, sharding and queueing each relieve one capacity limit of that setup. Replication, circuit breakers and graceful degradation keep it available when parts of it fail.

## Agenda

1. Client Server Architecture
2. Scalability Patterns
3. Limitations
4. Extending Client Server Architecture
5. Availability/Reliability Patterns
6. Conclusion

---

## Client Server Architecture

- Client-server architecture
- RESTful API
- Stateful vs. stateless services

![w:900](./assets/client-server-db.png)

---

## Scalability Patterns

### 1. Load Balancing

Problem: A single server cannot handle the volume of requests.

Solution: Scale horizontally, with a [[systems/distributed-systems/scaling/load-balancing|load balancer]] distributing requests across multiple servers.

![w:900px](./assets/load-balancer.png)

---

## Scalability Patterns

### 2. Caching

Problem: The database is slow and cannot keep up with the reads.

Solution: Cache frequently or recently accessed data to reduce database load.

![w:900px](./assets/cache.png)

---

## Scalability Patterns

### 3. Database Sharding/Partitioning

Problem: The database is very large and cannot keep up with the writes.

Solution: Split the database into smaller, more manageable pieces. A designated *partition key* determines which shard a write goes to.

![w:900p](./assets/sharding.png)

---

## Scalability Patterns

### 4. Queueing

Problem: Bursts of traffic arrive faster than the system can process requests.

Solution: Put requests on a message queue and process them asynchronously.

![w: auto h: 400px](./assets/message-queue.png)

---

## Limitations

### SQL Databases

Problem: The ACID properties of SQL databases limit how far they scale.

- 1,000 writes/sec - Use more than one instance (sharding)
- 10,000 reads/sec - Use read replicas
- 1 TB (1000 GB) - Use partitioning
- Index larger than memory - B-tree lookups start to read from disk

Solution: Add replicas, shard, or use a different database

---

## Limitations

#### NoSQL Databases

- Many NoSQL databases scale horizontally and efficiently by default
- Many give up some ACID guarantees and indexing capabilities in exchange for effectively unlimited scalability, given the right schema design
- E.g. Cassandra, MongoDB, DynamoDB (the last two now offer ACID transactions across several items)

---

## Limitations

### Networks

Problem: At scale, network latency and throughput can become a bottleneck.

- 50 ms - Good latency over the internet
- 0.5 ms - Good latency within a data center
- 1 Gbps - Start thinking about multiple servers (or multiple network interfaces)

Solution: Add more servers and route network traffic, use CDNs/edge caching

---

## Limitations

### Single Hosts

Problem: A single host has limited CPU, memory and disk I/O.

- 100 GB working set of data in memory - Consider sharding or partitioning
- 1 GB data to cache - Consider using a distributed cache
- 10,000 requests/sec - Consider adding more servers

Solution: Partition write-heavy workloads, and cache data upstream of read-heavy workloads to reduce the number of requests.

---

### Service-Oriented Architecture (SOA)

Problem: A monolithic architecture is hard to maintain and scale.

Solution: Break the monolith into [[systems/distributed-systems/scaling/scaling-web-services|smaller, more manageable services]]. Each service is responsible for a specific task and can be scaled independently.

![w:900px](./assets/soa.png)

---

## Extending Client Server Architecture

### API Gateway

Problem: Clients need to reach several services whose interfaces differ.

Solution: An API Gateway routes each request to the appropriate service.

![](./assets/api-gateway.png)

---

## Availability/Reliability Background

- Availability: the system is operational and accessible
- Reliability: the system performs as expected under normal conditions

Why do we need a [[systems/databases/foundations/ch1-reliable-scalable-and-maintainable-applications|reliable]] system?

- 99.999% uptime = 5.26 minutes of downtime per year
- With 100 services, each with 99.999% uptime, the system *could* be down for 8.76 hours per year (assuming everything is a single point of failure)

For comparison, AWS EC2's *Service Level Agreement* is 99.99% uptime for instances spread over two or more availability zones, which allows 52.56 minutes of downtime per year. For a single instance it is 99.5%, or about 44 hours.

A system built on cloud services therefore still needs reliability measures of its own.

---

## Reliability Patterns

### 1. Replication

Problem: A stateful, purpose-built service needs to be highly available.

Solution: [[systems/distributed-systems/replication-and-consistency/primary-backup|Primary]] forwards writes to [[systems/databases/distributed-data/ch5-replication|replicas]], which can take over if the primary fails

![](./assets/replication.png)

---

## Reliability Patterns

### 2. Circuit Breaker

- Prevents system failures from cascading
- Monitors and isolates failing components

![](./assets/circuit-breaker.png)

---

## Reliability Patterns

### 3. Graceful Degradation

Design systems to keep at least partial functionality during failures.

- If a service is down, show cached data.
- If a service is overloaded, time out and retry later.

Limit hard dependencies and keep services decoupled.

---

## Questions?

## Related

- [[reference/slides/system-design-interviews|System Design Interviews]]
- [[systems/research/design-principles/hints-for-computer-system-design|Hints for Computer System Design]]
- [[systems/distributed-systems/scaling/scaling-web-services|Scaling Web Services with Distributed Architectures]]
- [[systems/databases/foundations/ch1-reliable-scalable-and-maintainable-applications|Fundamentals of Data-Intensive Application Design and Scalability]]
- [[systems/databases/distributed-data/preface|Scalable Distributed Data Systems]]
- [[systems/databases/distributed-data/ch5-replication|Replication Strategies in Distributed Data Systems]]
- [[systems/distributed-systems/replication-and-consistency/primary-backup|Primary Backup]]
