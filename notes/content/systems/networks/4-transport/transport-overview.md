---
title: Transport Layer Overview
aliases:
  - networks/4-transport/transport-overview
category: Networks
tags:
  - transport-layer
  - tcp
  - udp
  - datagrams
  - bytestreams
  - encapsulation
  - ports
date: 2024-02-25
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: How ports carry a packet from a host to a process, what the headers cost on Ethernet, and the transport layer's two service models, datagrams over UDP and bytestreams over TCP.
sources:
  - title: "CSE 461: Computer Networks, University of Washington"
    url: https://courses.cs.washington.edu/courses/cse461/
    type: lecture
  - title: "Computer Networks: A Systems Approach"
    url: https://book.systemsapproach.org/
    type: textbook
  - title: "RFC 9293: Transmission Control Protocol (TCP)"
    url: https://www.rfc-editor.org/rfc/rfc9293
    type: spec
---

When a packet reaches a host, which process should receive it? The network layer delivers packets between hosts on a best-effort basis, and the IP header names only the host. The transport layer extends that delivery to application processes, and its protocols run in the end hosts rather than in routers. TCP and UDP headers add 16-bit source and destination ports, and the receiver uses them to demultiplex each segment to a socket.

UDP demultiplexes on the local address and port alone. A TCP connection is identified by the addresses and ports of both ends ([RFC 9293](https://www.rfc-editor.org/rfc/rfc9293)). A web server on port 443 therefore holds one connection per client.

## Encapsulation

Application data is carried in segments (datagrams in UDP), segments in packets, and packets in frames. Each layer adds its own header.

```mermaid
flowchart LR
    A[Application data] --> S[Segment, transport layer]
    S --> P[Packet, network layer]
    P --> F[Frame, link layer]
```

On Ethernet the largest packet (the MTU) is 1500 bytes. IPv4 and TCP headers without options take 20 bytes each. That leaves 1460 bytes of data, the maximum segment size (MSS) TCP advertises. UDP's 8-byte header leaves 1472.

Ethernet adds 18 bytes of header and checksum, so data fills 1460 of 1518 frame bytes (96%).

## Service models

[[systems/networks/4-transport/UDP|UDP]] delivers messages, or datagrams, as discrete units that travel independently. It adds only ports and a checksum, and any datagram may be lost, duplicated or reordered. [[systems/networks/4-transport/TCP|TCP]] delivers a bytestream, an ordered stream of bytes, with retransmission, [[systems/networks/4-transport/flow-control|flow control]] and congestion control.

Suppose a sender writes 100 bytes and then 200. A UDP receiver reads two datagrams of those sizes, if they arrive, because datagrams preserve message boundaries. A TCP receiver may read 300 bytes at once, or 150 and 150, since TCP guarantees no correlation between segment boundaries and write boundaries (RFC 9293, §3.7). An application that sends messages over TCP must delimit them itself, as HTTP/2 does with a length field per frame.

An application that needs reliable, in-order delivery more than low latency uses TCP. Real-time media uses UDP instead, because a retransmitted audio frame arrives too late to play.

## Related notes

- [[systems/networks/4-transport/TCP|TCP]]
- [[systems/networks/4-transport/UDP|UDP]]
- [[systems/networks/4-transport/flow-control|flow control]]
- [[systems/networks/0-foundation/3-performance|network performance]]
