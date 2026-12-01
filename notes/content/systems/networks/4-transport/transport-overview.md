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
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Port demultiplexing, header overhead on Ethernet, and the transport layer's two service models, datagrams via UDP and bytestreams via TCP.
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

The transport layer provides end-to-end communication between application processes on different hosts, built on the network layer's best-effort delivery of packets between hosts. Transport protocols run in the end hosts, not in routers.

IP delivers a packet to a host; to reach a process, TCP and UDP headers carry 16-bit source and destination ports, which the receiver uses to demultiplex each segment to a socket. UDP demultiplexes on the local address and port alone. A TCP connection is identified by the addresses and ports of both ends ([RFC 9293](https://www.rfc-editor.org/rfc/rfc9293)), so a web server on port 443 holds one connection per client.

## Encapsulation

Application data is carried in segments (datagrams in UDP), segments in packets, and packets in frames, each layer adding its own header.

```mermaid
flowchart LR
    A[Application data] --> S[Segment, transport layer]
    S --> P[Packet, network layer]
    P --> F[Frame, link layer]
```

On Ethernet the largest packet (the MTU) is 1500 bytes. IPv4 and TCP headers without options take 20 bytes each, leaving 1460 bytes of data, the maximum segment size (MSS) TCP advertises; UDP's 8-byte header leaves 1472. With Ethernet's 18 bytes of header and checksum, data fills 1460 of 1518 frame bytes (96%).

## Service models

Messages, or datagrams, are discrete units delivered independently. [[systems/networks/4-transport/UDP|UDP]] provides them, adding only ports and a checksum, so each may be lost, duplicated or reordered. Bytestreams are ordered streams of bytes, and [[systems/networks/4-transport/TCP|TCP]] provides them with retransmission, [[systems/networks/4-transport/flow-control|flow control]] and congestion control.

Only datagrams preserve message boundaries. If a sender writes 100 bytes, then 200, a UDP receiver reads two datagrams of those sizes, if they arrive. A TCP receiver may read 300 bytes at once, or 150 and 150, since TCP guarantees no correlation between segment boundaries and write boundaries (RFC 9293, §3.7). Applications must delimit messages sent over TCP, as HTTP/2 does with a length field per frame.

The choice depends on whether an application needs reliable, in-order delivery more than low latency. A retransmitted audio frame arrives too late to play, so real-time media uses UDP.

## Related notes

- [[systems/networks/4-transport/TCP|TCP]]
- [[systems/networks/4-transport/UDP|UDP]]
- [[systems/networks/4-transport/flow-control|flow control]]
- [[systems/networks/0-foundation/3-performance|network performance]]
