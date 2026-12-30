---
title: Scaling Services
category: Distributed Systems
tags:
  - sharding
  - load-balancing
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "When one machine is too small, what you want more of decides what has to be divided: the front ends, the requests or the data."
authors:
  - elimelt
  - claude-opus-5-5
---

A second machine helps only if the work can be divided, and what you have to divide depends on what you want more of.

| You want more | Then you need to know | Read |
| --- | --- | --- |
| pages built each second, or pages that arrive sooner | what a machine may keep if you are to copy it, move it or lose it | [[systems/distributed-systems/scaling/scaling-web-services\|One site grown step by step]] |
| requests answered at once | which of several equal servers gets the next request, and how far to trust a count that is a little old | [[systems/distributed-systems/scaling/load-balancing\|How many servers to compare]] |
| room for data, or for writes | who holds which key, so that a new server takes its share and little else is copied | [[systems/distributed-systems/scaling/sharding\|Two steps from key to server]] |

Start with the growing site. It shows where the other two problems come from, and what a cache takes off the database until the day it fails. After that, either of the others can come first.

A server that holds part of the data can also fail, so each part needs [[systems/distributed-systems/replication-and-consistency/index|copies that are kept in agreement]]. [[systems/distributed-systems/case-studies/dynamo-db|Dynamo]] is worth reading for how one system combined the two: it spreads the keys over its nodes and stores each on several of them.

Adding machines takes time. For the minutes when more arrives than all of them can serve, see [[systems/scheduling/4-cluster-and-datacenter/admission-control-backpressure-overload|which requests to refuse]].
