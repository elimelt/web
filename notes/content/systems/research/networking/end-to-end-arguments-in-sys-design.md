---
title: End-to-End Arguments in System Design
aliases:
  - systems-research/end-to-end-arguments-in-sys-design
  - systems/research/end-to-end-arguments-in-sys-design
category: Systems Research
tags:
  - system design
  - end-to-end
  - design
  - networking
  - paper-notes
date: 2025-01-14
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: draft
description: Review notes on Saltzer, Reed and Clark's end-to-end argument, which holds that functions such as reliability belong at the endpoints and that lower-level implementations are justified only as performance optimizations.
sources:
  - title: End-to-End Arguments in System Design (1984)
    url: https://web.mit.edu/Saltzer/www/publications/endtoend/endtoend.pdf
    type: paper
---

The end-to-end argument of [Saltzer, Reed and Clark](https://web.mit.edu/Saltzer/www/publications/endtoend/endtoend.pdf) holds that a function such as reliable delivery can be implemented completely and correctly only with the knowledge and help of the application at the endpoints of a communication system. A lower-level implementation of the same function is therefore justified only as a performance optimization.

## Citation

- J. H. Saltzer, D. P. Reed and D. D. Clark, [End-to-End Arguments in System Design](https://web.mit.edu/Saltzer/www/publications/endtoend/endtoend.pdf), *ACM Transactions on Computer Systems* 2(4):277–288, November 1984. An earlier version appeared at the 2nd International Conference on Distributed Computing Systems in 1981.

## Problem

The problem is where, in a layered system, to place a function such as error checking, encryption or delivery acknowledgment. Placing it in the lower layers, so that every application obtains it without further work, is an attractive option. The paper argues that this placement is usually wrong.

## Main idea

The paper's running example is careful file transfer from host A to host B. Reliable delivery by the network does not make the transfer correct, because the file can be damaged in places the network never sees: a disk fault on either host, a bug in the file system or transfer program while it buffers and copies the data, a transient processor or memory error, or a crash of either host partway through. The paper's remedy is an end-to-end check and retry. B stores the file, reads it back, computes a checksum and sends it to A, which compares it with a checksum of the original and restarts the transfer on a mismatch. Since this check must exist anyway, a reliable network is redundant for correctness.

The paper reports a case at MIT. A network of local networks joined by gateways checksummed each packet on every hop, and application programmers assumed from this that transfers were reliable. The data was unprotected while it sat in a gateway's memory, and one gateway developed a fault that swapped a pair of bytes about once per million bytes copied. Operating-system source files that passed through it were corrupted, and their owners repaired them by hand from old printed listings. Every hop check passed.

The paper applies the same reasoning to delivery acknowledgment, encryption, duplicate suppression, FIFO ordering and transaction management. The ARPANET, for example, returned a "Request for Next Message" (RFNM) to the sender once a message reached the destination host, but the sender usually needs to know whether the destination application acted on the message, which only that application can report. Encryption in the network leaves the data in cleartext inside the destination host, and the application must still authenticate the message itself.

## When a lower layer should repeat the function

The cost of the endpoint check grows with the error rate below it. Consider a file of 1,000 packets crossing a link that loses each packet independently with probability $p$, where the only recovery is the end-to-end check, which resends the whole file. A transfer succeeds with probability $(1-p)^{1000}$.

- At $p = 0.001$ this is $0.37$, so the expected number of attempts is about $2.7$. The endpoint check alone is adequate.
- At $p = 0.01$ it is $4.3 \times 10^{-5}$, so the expected number of attempts is about $23{,}000$, or roughly $2.3 \times 10^7$ packet transmissions. If the link instead retransmits each lost packet itself, the expected count is $1000/0.99 \approx 1{,}010$ transmissions.

Hop-by-hop recovery is therefore a performance optimization on lossy links, and the endpoint check remains for everything else. In [[systems/networks/2-direct-links/wireless|802.11]], for example, receivers acknowledge every frame and senders retransmit at the link layer, beneath the end-to-end recovery of [[systems/networks/4-transport/TCP|TCP]]. The paper names two costs of such a mechanism: every application using the layer pays for it, including those that do not need it, and the lower layer has less information than the application about what recovery is worth.

The argument also depends on what counts as an endpoint. For a real-time voice call, low-level retransmission is counterproductive, because a late packet is no better than a lost one. The end-to-end check is the listener, who can ask the speaker to repeat a phrase. For voice mail, where delay does not matter, reliable delivery is useful.

Relying only on endpoint checks has two further costs. An error is detected only after the corrupted data has crossed the whole path, and the failure is observed far from the component that caused it, which makes the faulty hop harder to locate.

## Sources

- [End-to-End Arguments in System Design](https://web.mit.edu/Saltzer/www/publications/endtoend/endtoend.pdf)

## Related notes

- [[systems/research/networking/internet-design-philosophy|Design Philosophy of DARPA Internet Protocols]]
- [[systems/research/design-principles/hints-for-computer-system-design|Hints for Computer System Design]]
- [[systems/networks/2-direct-links/retransmission|Automatic Repeat reQuest (ARQ)]]
