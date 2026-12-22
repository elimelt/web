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
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: draft
description: "Notes on Saltzer, Reed and Clark's end-to-end argument. Functions such as reliability belong at the endpoints, and a lower-level implementation is justified only as a performance optimization."
sources:
  - title: End-to-End Arguments in System Design (1984)
    url: https://web.mit.edu/Saltzer/www/publications/endtoend/endtoend.pdf
    type: paper
---

At MIT, a network of local networks joined by gateways checksummed each packet on every hop. Application programmers assumed from this that transfers were reliable. The data was unprotected while it sat in a gateway's memory, though, and one gateway developed a fault that swapped a pair of bytes about once per million bytes copied. Operating-system source files that passed through it were corrupted although every hop check passed, and their owners repaired them by hand from old printed listings.

[Saltzer, Reed and Clark](https://web.mit.edu/Saltzer/www/publications/endtoend/endtoend.pdf) report this case in support of the end-to-end argument. A function such as reliable delivery can be implemented completely and correctly only with the knowledge and help of the application at the endpoints of a communication system. A lower-level implementation of the same function is therefore justified only as a performance optimization.

## Where to put a function

The question is where, in a layered system, to place a function such as error checking, encryption or delivery acknowledgment. Placing it in the lower layers is an attractive option, since every application then obtains it without further work. The paper argues that this placement is usually wrong.

## Careful file transfer

The paper's running example is careful file transfer from host A to host B. Reliable delivery by the network does not make the transfer correct, because the file can be damaged in places the network never sees:

- a disk fault on either host;
- a bug in the file system or transfer program while it buffers and copies the data;
- a transient processor or memory error;
- a crash of either host partway through.

The paper's remedy is an end-to-end check and retry. B stores the file, reads it back, computes a checksum and sends it to A. A compares it with a checksum of the original and restarts the transfer on a mismatch. Since this check must exist anyway, a reliable network is redundant for correctness.

The same reasoning applies to delivery acknowledgment, encryption, duplicate suppression, FIFO ordering and transaction management. The ARPANET, for example, returned a "Request for Next Message" (RFNM) to the sender once a message reached the destination host. The sender usually needs to know whether the destination application acted on the message, and only that application can report it. Encryption in the network leaves the data in cleartext inside the destination host, and the application must still authenticate the message itself.

## When a lower layer should repeat the function

The cost of the endpoint check grows with the error rate below it. Consider a file of 1,000 packets crossing a link that loses each packet independently with probability $p$. Suppose the only recovery is the end-to-end check, which resends the whole file. A transfer then succeeds with probability $(1-p)^{1000}$.

- At $p = 0.001$ this is $0.37$, so the expected number of attempts is about $2.7$. The endpoint check alone is adequate.
- At $p = 0.01$ it is $4.3 \times 10^{-5}$, so the expected number of attempts is about $23{,}000$, or roughly $2.3 \times 10^7$ packet transmissions. If the link instead retransmits each lost packet itself, the expected count is $1000/0.99 \approx 1{,}010$ transmissions.

On lossy links, hop-by-hop recovery is a performance optimization, and the endpoint check remains for everything else. In [[systems/networks/2-direct-links/wireless|802.11]], for example, receivers acknowledge every frame and senders retransmit at the link layer, beneath the end-to-end recovery of [[systems/networks/4-transport/TCP|TCP]].

The paper names the costs of such a mechanism. Every application using the layer bears its overhead, including those that do not need it, and the lower layer has less information than the application about what recovery is worth.

What counts as an endpoint depends on the application. For a real-time voice call, low-level retransmission is counterproductive, because a late packet is no better than a lost one. The end-to-end check is the listener, who can ask the speaker to repeat a phrase. For voice mail, where delay does not matter, reliable delivery is useful.

Relying only on endpoint checks has costs of its own. An error is detected only after the corrupted data has crossed the whole path. The failure is also observed far from the component that caused it, and the faulty hop is then harder to locate.

## Sources

- J. H. Saltzer, D. P. Reed and D. D. Clark, [End-to-End Arguments in System Design](https://web.mit.edu/Saltzer/www/publications/endtoend/endtoend.pdf), *ACM Transactions on Computer Systems* 2(4):277–288, November 1984. An earlier version appeared at the 2nd International Conference on Distributed Computing Systems in 1981.

## Related notes

- [[systems/research/networking/internet-design-philosophy|Design Philosophy of DARPA Internet Protocols]]
- [[systems/research/design-principles/hints-for-computer-system-design|Hints for Computer System Design]]
- [[systems/networks/2-direct-links/retransmission|Automatic Repeat reQuest (ARQ)]]
