---
title: Networking Papers
category: Networks
tags:
  - papers
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Notes on three papers about which functions belong in the network and which in the hosts: end-to-end arguments, the design philosophy of the Internet protocols, and the development of the DNS."
authors:
  - elimelt
  - claude-opus-5-5
---

The three papers here concern which functions belong inside a network and which in the programs at its ends. The first gives the general argument.

1. [End-to-End Arguments in System Design](/systems/research/networking/end-to-end-arguments-in-sys-design) (Saltzer, Reed and Clark, 1984): checks inside the network save work, but only the two ends can verify a transfer. A figure shows which checks detect damage at each point between two disks.
2. [The Design Philosophy of the DARPA Internet Protocols](/systems/research/networking/internet-design-philosophy) (Clark, 1988): the seven goals of the Internet in order of importance, and the decisions that a different order changes. Survival comes first, so the network must not hold the only copy of a connection's state.
3. [Development of the Domain Name System](/systems/research/networking/development-of-the-dns) (Mockapetris and Dunlap, 1988): caching with expiry times, why 20 to 60% of the root servers' answers were negative, and how later standards extended negative caching.

The protocols themselves are explained in the [networks](/systems/networks) notes, for instance [TCP](/systems/networks/4-transport/tcp), [DNS](/systems/networks/5-application/dns), and [the state that routers keep](/systems/networks/3-network/networking-services).
