---
title: System Design Interviews
aliases:
  - slides/system-design-interviews
category: Software Engineering
tags:
  - system design
  - interviews
  - career
  - technical interviews
  - scalability
  - performance
date: 2025-03-05
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
description: The format of a system design interview, with each stage worked through on a URL shortener.
sources:
  - original slide deck
---

A URL shortener serves as the running example for each stage of the interview, from clarifying requirements to discussing trade-offs.

## Agenda

- Introduce the concept of a system design interview
- Cover the format and structure of the interview, and what might be expected of you
- Some basic principles to get you started, and ways to learn more

---

## What is a System Design Interview?

- Given a set of features or requirements, you design the high-level architecture and interface of a system
- Far more open-ended than a coding interview
- Tests how you gather and clarify requirements, evaluate tradeoffs and justify technical decisions
- Less common for intern and new-grad roles, but still possible
- Comes up more often after you graduate, and is a useful skill to start developing

---

## Example

Design a URL shortening service, which takes a long, complex web address and converts it into a shorter, more manageable link. The shorter URL redirects users to the original destination, so links are easier to share.

---

## Format/Structure of the Interview

- Requirements clarification (functional and non-functional)
- Back-of-envelope estimations (scale, throughput, storage)
- System interface design (APIs, data models)
- High-level architecture (components and data flow)
- Details of notable components
- Addressing bottlenecks and edge cases
- Trade-off discussion and potential improvements

There is no single right way to run the interview, and you might not need to touch on every stage.

---

## Format/Structure of the Interview

### Requirements Clarification (Functional and Non-Functional)

- Functional: what your system does and which features it supports
  - e.g. takes a long, complex web address and converts it into a shorter, more manageable link
- Non-functional: everything else
  - e.g. support 3 million concurrent users at peak

---

## Format/Structure of the Interview

### Back-of-envelope estimations (scale, throughput, storage)

- Calculate the expected [[systems/databases/foundations/ch1-reliable-scalable-and-maintainable-applications|scale]] of your system
  - e.g. 100M new URLs per month = ~40 URLs/second
- Estimate storage requirements
  - e.g. 500 bytes per URL × 100M = 50 GB/month
- Determine the read/write ratio
  - e.g. 10:1 read:write ratio = ~400 reads/second
- Calculate bandwidth needs
  - e.g. 500 bytes × 400 reads/second = 200KB/second

---

## Format/Structure of the Interview

### System interface design (APIs, data models)

- Define the API endpoints or interfaces
  - e.g. createShortURL(api_key, original_url, custom_alias=null)
  - e.g. getOriginalURL(short_url)
- Specify input and output parameters
  - e.g. Returns: shortened_url or error message
- Define [[systems/databases/foundations/ch2-data-models-and-query-languages|data models]] and schemas
  - e.g. URL object: {id, original_url, short_key, created_at, expires_at}

---

## Format/Structure of the Interview

### High-level architecture (components and data flow)

- Identify the main components of your system
  - e.g. Load balancers, web servers, application servers, databases, caches
- Show how data flows between components
  - e.g. Client → Load balancer → Web server → App server → Database
- Specify communication patterns
  - e.g. Synchronous API calls, asynchronous message queues
- Select technologies for each component
  - e.g. NGINX for load balancing, Redis for caching, PostgreSQL for database

---

## Format/Structure of the Interview

### Details of notable components

- Go deep on the one or two most important components
  - e.g. URL shortening algorithm: MD5 hash + Base62 encoding
- Explain specific algorithms or data structures
  - e.g. Bloom filter to check if URL already exists
- Give the database schema with tables and relationships
  - e.g. URLs table with indexes on short_key for O(1) lookups
- Describe the caching strategy and policies
  - e.g. LRU cache for frequently accessed URLs with 80% hit rate

---

## Format/Structure of the Interview

### Addressing bottlenecks and edge cases

- Identify potential bottlenecks
  - e.g. Database becomes read bottleneck at scale
- Propose a solution for each bottleneck
  - e.g. Add read replicas, implement caching layer
- Discuss single points of failure
  - e.g. Load balancer failover strategy with leader-follower setup
- Handle edge cases
  - e.g. URL collision resolution, handling expired URLs

---

## Format/Structure of the Interview

### Trade-off discussion and potential improvements

- Discuss the trade-offs made in your design
  - e.g. Consistency vs availability: choosing eventual consistency
- Weigh cost against performance
  - e.g. In-memory cache is faster but more expensive than disk storage
- Address security
  - e.g. Rate limiting to prevent abuse, input validation
- Suggest future improvements
  - e.g. Geographic distribution for lower latency, analytics features

---

## [Part 2](system-design.html)

## Related

- [[reference/slides/system-design|Patterns for Scalability and Reliability in Systems]]
- [[reference/slides/getting-a-return-offer|How to Get a Return Offer]]
- [[systems/databases/foundations/ch1-reliable-scalable-and-maintainable-applications|Fundamentals of Data-Intensive Application Design and Scalability]]
- [[systems/databases/foundations/ch2-data-models-and-query-languages|Data Models and Relationships in Database Systems]]
- [[systems/databases/derived-data/ch10-batch-processing|Batch Processing Systems and MapReduce Fundamentals]]
