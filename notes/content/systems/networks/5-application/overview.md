---
title: Application Layer Overview
aliases:
  - networks/5-application/overview
category: Networks
tags:
  - application-layer
  - http
  - dns
  - tcp
  - udp
  - quic
  - reliability
date: 2024-03-04
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: draft
description: Why an application protocol runs over TCP or UDP, and which delivery guarantees each transport leaves to the application, with interactive audio, DNS and HTTP as examples.
sources:
  - title: "CSE 461: Computer Networks, University of Washington"
    url: https://courses.cs.washington.edu/courses/cse461/
    type: lecture
  - title: "Computer Networks: A Systems Approach"
    url: https://book.systemsapproach.org/
    type: textbook
  - title: "RFC 7766: DNS Transport over TCP - Implementation Requirements"
    url: https://datatracker.ietf.org/doc/html/rfc7766
    type: spec
---

Take a call that sends one 20 ms audio frame per packet over a path with a 100 ms round-trip time, and drop one packet. Over TCP, the loss is detected after three duplicate ACKs, which the next three packets trigger (60 ms). The retransmission takes another round trip. The frame arrives 160 ms late, and TCP holds every later frame behind it. Over UDP the receiver conceals one 20 ms gap.

For interactive audio a late packet is as useless as a lost one, and [ITU-T G.114](https://www.itu.int/rec/T-REC-G.114/en) targets one-way delay below 150 ms.

The two outcomes differ because of the transport beneath the application. An application-layer protocol defines the messages that application processes exchange and the action each one triggers. The transport it runs over, in practice TCP or UDP, determines which delivery guarantees the application receives and which it must provide itself. [[systems/networks/4-transport/TCP|TCP]] delivers a reliable, in-order byte stream with flow and congestion control, after a handshake. [[systems/networks/4-transport/UDP|UDP]] delivers datagrams with port numbers and a checksum, and nothing else. Neither transport bounds delay.

Voice and video typically use [RTP over UDP](https://datatracker.ietf.org/doc/html/rfc3550). RTP adds sequence numbers and timestamps but no retransmission. Fast-paced games use UDP because each state update supersedes the last.

## DNS and HTTP

[[systems/networks/5-application/DNS|DNS]] sends most queries over UDP. A lookup is one small request and one small response, so it takes one round trip. TCP would add a handshake round trip and per-connection state on the server. Over UDP the client handles loss itself, by resending the query after a timeout. Responses too large for UDP (retried after truncation) and zone transfers use TCP, and [RFC 7766](https://datatracker.ietf.org/doc/html/rfc7766) requires both transports.

[[systems/networks/5-application/HTTP|HTTP]]/1.1 and HTTP/2 run over TCP because a page must arrive complete. [HTTP/3](https://www.rfc-editor.org/rfc/rfc9114) runs over QUIC, which implements reliability, congestion control and independent streams over UDP. One lost packet then does not stall every stream ([[systems/networks/5-application/quic-http2-http3|QUIC, HTTP/2, and HTTP/3]]).

An application that chooses UDP moves the guarantees it needs into its own code or its library. [[systems/research/networking/end-to-end-arguments-in-sys-design|End-to-End Arguments in System Design]] argues for that placement.

## Related notes

- [[systems/networks/5-application/HTTP|HTTP]]
- [[systems/networks/5-application/DNS|DNS]]
- [[systems/networks/5-application/CDNs|content delivery networks]]
- [[systems/networks/4-transport/transport-overview|transport layer overview]]
- [[systems/research/networking/end-to-end-arguments-in-sys-design|End-to-End Arguments in System Design]]
