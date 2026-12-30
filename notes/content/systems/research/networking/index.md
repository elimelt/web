---
title: Networking Papers
category: Networks
tags:
  - papers
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Three papers on what to leave to the middle of a network, in the order to read them, and how they fit together."
authors:
  - elimelt
  - claude-opus-5-5
---

What should you leave to the routers and servers between two programs, and what must the programs do themselves? The authors of these three papers had to decide.

1. [End-to-End Arguments in System Design](/systems/research/networking/end-to-end-arguments-in-sys-design) (Saltzer, Reed and Clark, 1984). Files were damaged on their way although every check had passed. In the note you damage one yourself and see which checks notice. **The middle can save the ends work, but only the ends can make sure.** Start here.
2. [Design Philosophy of DARPA Internet Protocols](/systems/research/networking/internet-design-philosophy) (Clark, 1988). The Internet was built for seven goals, in a strict order. Put another one first and see which decisions change. Survival came first, so **the middle must not hold the only copy** of what a conversation needs.
3. [Development of the Domain Name System](/systems/research/networking/development-of-the-dns) (Mockapetris and Dunlap, 1988). Servers all over the network remember names for others. **The middle may hold a copy that expires.** To the authors' surprise, 20 to 60% of the root servers' answers then said that there was no such name, and the note asks why.

The second paper ends by proposing such memory for gateways too: they may forget it, because the hosts will tell them again.

The protocols themselves are explained in the [networks](/systems/networks) notes, for instance [TCP](/systems/networks/4-transport/tcp), [DNS](/systems/networks/5-application/dns), and [what a router has to remember](/systems/networks/3-network/networking-services).
