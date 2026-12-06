---
title: Scaling Services
category: Distributed Systems
tags:
  - distributed systems
  - sharding
  - load balancing
  - web services
date: 2026-12-06
status: evergreen
description: "Index of the notes on spreading a service over many machines: load balancing, sharding, and the architectures used to scale web services."
---

A service that outgrows one machine has to split its requests and its data across many. These notes cover how requests are dispatched to servers, how keys are assigned to servers and moved when servers join or load shifts, and the sequence of architectures used to scale a web service.

## Reading order

1. [[systems/distributed-systems/scaling/load-balancing|Load Balancing]]
2. [[systems/distributed-systems/scaling/sharding|Sharding]]
3. [[systems/distributed-systems/scaling/scaling-web-services|Scaling Web Services with Distributed Architectures]]
