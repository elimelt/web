---
title: Scaling Services
category: Distributed Systems
tags:
  - sharding
  - load-balancing
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Notes on running a service on more machines: stateless front ends and caches, load balancing, and sharding."
authors:
  - elimelt
  - claude-opus-5-5
---

Adding machines increases the capacity of a service only if its work can be divided among them. These notes cover how to divide page building, requests and data.

| To increase | You need to decide | Note |
| --- | --- | --- |
| pages built per second, or the speed at which a page arrives | what state a machine may keep if it is to be copied, moved or lost | [[systems/distributed-systems/scaling/scaling-web-services\|Scaling web services]] |
| requests answered at once | which of several equal servers gets the next request, and how far to rely on stale counts of their load | [[systems/distributed-systems/scaling/load-balancing\|Load balancing]] |
| storage, or writes per second | which server holds which key, so that adding a server moves few keys | [[systems/distributed-systems/scaling/sharding\|Sharding]] |

Read about web services first. That note shows where the other two are needed, and how much of the read load a cache keeps from the database.

A server that holds part of the data can fail, so each part needs [[systems/distributed-systems/replication-and-consistency/index|replicas that are kept in agreement]]. [[systems/distributed-systems/case-studies/dynamo-db|Dynamo]] does both: it spreads the keys over its nodes and stores each on several of them.

Adding machines takes minutes. Until they are ready, an overloaded service has to [[systems/scheduling/4-cluster-and-datacenter/admission-control-backpressure-overload|choose which requests to refuse]].
