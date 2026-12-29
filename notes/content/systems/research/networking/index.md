---
title: Networking Papers
category: Networks
tags:
  - papers
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Three papers on what the middle of a network can be trusted with, in the order to read them, and how they answer each other."
authors:
  - elimelt
  - claude-opus-5-5
---

What can you trust the middle of a network with? These three papers were written by people who had to decide, and each gives a part of the answer.

1. [End-to-End Arguments in System Design](/systems/research/networking/end-to-end-arguments-in-sys-design) (Saltzer, Reed and Clark, 1984). **Not with being right.** You damage a file on its way and see which checks notice. Only a check between the two ends covers everything, and the others save time. Start here.
2. [Design Philosophy of DARPA Internet Protocols](/systems/research/networking/internet-design-philosophy) (Clark, 1988). **Not with the only copy of anything.** You reorder the goals behind TCP/IP and see what else could have been built. Connections are remembered by the hosts because survival came first, and the goals at the bottom paid for it.
3. [Development of the Domain Name System](/systems/research/networking/development-of-the-dns) (Mockapetris and Dunlap, 1988). **With a copy that expires.** Names are remembered all over the network, each for a limited time, so a server needn't know who holds a copy. What still reached the root servers was to a large part names that don't exist, and the note finds out who asked.

The second paper ends with the idea that the third is built on: memory in the middle does no harm if it runs out and somebody else has the original.

How the protocols work is in [networks](/systems/networks): [TCP](/systems/networks/4-transport/tcp), [DNS](/systems/networks/5-application/dns), and [what a router has to remember](/systems/networks/3-network/networking-services).
