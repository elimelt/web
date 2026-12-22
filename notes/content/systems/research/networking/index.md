---
title: Networking Papers
category: Systems Research
tags:
  - systems research
  - networking
  - internet
  - papers
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Index of the paper notes on the design of the internet: the end-to-end argument, the DARPA internet design philosophy, and the development of DNS."
authors:
  - elimelt
  - claude-opus-5-5
---

Saltzer, Reed and Clark (1984), Clark (1988) and Mockapetris and Dunlap (1988) each record design decisions in the internet architecture and the reasons their authors gave for them. The end-to-end argument holds that a function such as reliable delivery can be implemented completely only at the endpoints, and that a lower-level implementation is justified only as a performance optimization. Clark's paper ranks the goals of the DARPA protocols, with survivability first, and relates the datagram, the split of TCP from IP and fate sharing to that ranking. The DNS retrospective describes the distributed, hierarchical name database that replaced the centrally maintained host table.

Reading the end-to-end paper first gives the vocabulary for Clark's discussion of where connection state lives. The protocol mechanics themselves are in [[systems/networks/index|networks]].

## Architecture

- [[systems/research/networking/end-to-end-arguments-in-sys-design|End-to-End Arguments in System Design]]: review of the argument that functions such as reliability belong at the endpoints, with lower-level implementations justified as performance optimizations.
- [[systems/research/networking/internet-design-philosophy|Design Philosophy of DARPA Internet Protocols]]: Clark's ranked goals and the datagram, TCP/IP split, fate sharing and weaknesses that follow from them.

## Naming

- [[systems/research/networking/development-of-the-dns|Development of the Domain Name System]]: the requirements, name servers and resolvers, zones, caching and negative caching, measured performance, and the authors' lessons.
