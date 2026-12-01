---
title: Fundamentals of Data-Intensive Application Design and Scalability
aliases:
  - designing-data-intensive-applications/part-1-foundations-of-data-systems/ch1-reliable-scalable-and-maintainable-applications
category: Database Systems
tags:
  - reliability
  - scalability
  - maintainability
  - data-systems
  - performance
date: 2023-12-19
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Chapter 1 of Designing Data-Intensive Applications on reliability, scalability and maintainability, covering faults versus failures, load parameters and the Twitter fan-out example, response-time percentiles and tail latency amplification, and the three components of maintainability.
sources:
  - title: Designing Data-Intensive Applications, Martin Kleppmann
    url: https://dataintensive.net/
    type: book
---

Chapter 1 of [Designing Data-Intensive Applications](https://dataintensive.net/) by Martin Kleppmann defines reliability, scalability, and maintainability, the three properties of a data system on which the rest of the book relies, and describes how each is reasoned about.

> [!abstract] Reliability, scalability, maintainability
> - **Reliability**: the system continues working correctly even when faults occur.
> - **Scalability**: as the system grows in data volume, traffic, or complexity, there are reasonable ways of coping with the growth.
> - **Maintainability**: engineers and operators can work on the system productively over time.

## Data intensive vs. compute intensive

An application is data-intensive when its principal difficulty lies in the volume, complexity, or rate of change of its data rather than in CPU work. Kleppmann observes that such applications are assembled from a few common components: databases, caches of expensive results, search indexes, stream processing that hands messages to other processes asynchronously, and batch processing of accumulated data.

## Reliability

A fault is one component of the system deviating from its spec. A failure is the system as a whole no longer providing the service the user needs. The probability of a fault cannot be reduced to zero, so the design goal is to keep faults from turning into failures.

> [!tip] Containing faults
> Fault-tolerant design assumes that components **will** deviate from spec and limits the consequences. Faults can also be induced deliberately, as Netflix's Chaos Monkey does by killing processes at random, to verify that the fault-handling mechanisms work.

### Hardware faults

Hardware faults include disk crashes, corrupted RAM, and failed power supplies. At the annual disk replacement rates of 2 to 4% that [Schroeder and Gibson](https://www.usenix.org/conference/fast-07/disk-failures-real-world-what-does-mttf-1000000-hours-mean-you) found common in the field, a cluster of 10,000 disks replaces one every one to two days. The traditional response is hardware redundancy, for example RAID for disks and dual power supplies. With many machines, and on cloud platforms where virtual machines can disappear without warning, the book argues for also tolerating the loss of whole machines in software.

### Software faults

Software faults are systematic errors, such as a bug that crashes every instance on the same bad input, a runaway process that exhausts a shared resource, or a cascading failure. They tend to be correlated across machines, which makes them more difficult to tolerate than hardware faults. Mitigations include thinking carefully about assumptions and interactions in the system, thorough testing, process isolation, letting processes crash and restart, and measuring system behavior in production. If a system is expected to provide some guarantee, for example that a message queue emits as many messages as it ingests, it can check that invariant while running and alert on any discrepancy.

### Human errors

In a [study of three large internet services](https://www.usenix.org/conference/usits-03/why-do-internet-services-fail-and-what-can-be-done-about-it), operator error was the largest single cause of failures in two of them, and configuration errors were its largest category. The mitigations Kleppmann lists are structural:

- Design systems in a way that minimizes opportunities for error
- Decouple the places where people make the most mistakes (for example, a sandbox environment) from the places where mistakes cause failures
- Test thoroughly at all levels
- Allow quick recovery, such as configuration rollback and gradual rollouts
- Set up detailed and clear monitoring

## Scalability

Scalability describes a system's ability to cope with increased load. Load is described with a few numbers that are easy to measure, called load parameters, such as requests per second, the read-write ratio, the cache hit rate, or the number of concurrent users.

Kleppmann frames scalability with two questions. When a load parameter increases and resources (CPU, memory, network bandwidth) are held fixed, how does performance degrade? When a load parameter increases, by how much must resources increase to keep performance unchanged?

### Example: Twitter home timelines

In 2012 Twitter served about 4.6k tweet posts per second on average and 300k home-timeline reads per second ([Krikorian](https://www.infoq.com/presentations/Twitter-Timeline-Scalability)). A timeline can be merged at read time from the tweets of everyone the reader follows, or precomputed by inserting each new tweet into the timeline cache of every follower (fan-out on write). At about 75 followers per tweet, fan-out turns 4.6k posts per second into 345k cache writes per second, and each read becomes one cache lookup. An account with 30 million followers makes one tweet cost 30 million writes, so Twitter fans out most tweets on write and merges those of the largest accounts at read time. The deciding load parameter is the distribution of followers per user, weighted by how often each user tweets.

### Latency and response time

Latency is the duration a request waits to be handled, during which it is latent, awaiting service. Response time is the delay between a client sending a request and receiving a response, so it includes network delays and queueing on top of service time.

### Measuring response time

Response time is described by percentiles rather than by the mean, with the median (p50) reported alongside tail percentiles such as p95, p99, and p999. Percentiles from different machines or time windows cannot be averaged; their histograms are added instead.

When a user request fans out to several backend calls and waits for all of them, the slowest call sets its response time. If each call independently exceeds its p99 with probability 0.01, a request making $n$ calls is slow with probability $1 - 0.99^n$, which is 63% for $n = 100$ ([Dean and Barroso](https://cacm.acm.org/research/the-tail-at-scale/)). Kleppmann calls this tail latency amplification. A [[systems/performance/tail-latency-percentiles#Fan-out amplification|measurement of fan-out]] shows where the independence assumption fails.

> [!warning] Averages hide the tail
> A mean response time gives no indication of how many users experience slow responses. Amazon states internal response-time requirements at p999 because the customers with the slowest requests are often those with the most data on their accounts, having made the most purchases, so the tail describes the experience of the most valuable customers.

### Coping with load

Scaling up (vertical scaling) means moving to a more powerful machine. Scaling out (horizontal scaling) means distributing the load across multiple smaller machines. Elastic systems add computing resources automatically when they detect a load increase. Kleppmann argues that no architecture scales for every application. A scalable architecture is built around assumptions about which operations will be common and which rare, that is, around its load parameters.

## Maintainability

Operability means making it easy for operations teams to keep the system running smoothly, by making common tasks easy and preferably automatic, and by providing thorough monitoring.

Simplicity means making it easy for new engineers to understand the system by removing as much accidental complexity as possible: complexity that is not inherent in the problem as users see it but arises only from the implementation. Kleppmann names abstraction as one of the best tools for removing it.

Evolvability means making it easy for engineers to change the system as requirements change. It depends largely on simplicity and abstraction, since a system that is easy to understand is easier to modify.

## Sources

- [Designing Data-Intensive Applications](https://dataintensive.net/), Martin Kleppmann, chapter 1
- Dean and Barroso, [The Tail at Scale](https://cacm.acm.org/research/the-tail-at-scale/), CACM 2013

## Related notes

- [[systems/databases/foundations/ch2-data-models-and-query-languages|data models and query languages]]
- [[systems/databases/foundations/ch3-storage-and-retrieval|storage and retrieval]]
- [[systems/databases/foundations/ch4-encoding-and-evolution|encoding and evolution]]
- [[systems/performance/tail-latency-percentiles|tail latency and percentiles]]
