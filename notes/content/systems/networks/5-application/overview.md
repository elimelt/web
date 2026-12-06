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
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: draft
description: How application-layer protocols choose between TCP and UDP, and which guarantees each leaves to the application.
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

An application-layer protocol defines the messages application processes exchange and the action each triggers. It runs over a transport protocol, in practice TCP or UDP, which determines the delivery guarantees the application receives and those it must provide itself.

[[systems/networks/4-transport/TCP|TCP]] delivers a reliable, in-order byte stream with flow and congestion control, after a handshake. [[systems/networks/4-transport/UDP|UDP]] delivers datagrams with port numbers and a checksum, and nothing else. Neither bounds delay.

## When retransmission arrives too late

For interactive audio a late packet is as useless as a lost one; [ITU-T G.114](https://www.itu.int/rec/T-REC-G.114/en) targets one-way delay below 150 ms. Take a call sending one 20 ms audio frame per packet over a path with a 100 ms round-trip time. Over TCP, a loss is detected after three duplicate ACKs, triggered by the next three packets (60 ms), and the retransmission takes another round trip, so the frame arrives 160 ms late and TCP holds every later frame behind it. Over UDP the receiver conceals one 20 ms gap. Voice and video typically use [RTP over UDP](https://datatracker.ietf.org/doc/html/rfc3550), which adds sequence numbers and timestamps but no retransmission. Fast-paced games use UDP because each state update supersedes the last.

## DNS and HTTP

[[systems/networks/5-application/DNS|DNS]] sends most queries over UDP because a lookup is one small request and one small response, so it takes one round trip, where TCP adds a handshake round trip and per-connection server state. The client resends after a timeout. Responses too large for UDP (retried after truncation) and zone transfers use TCP, and [RFC 7766](https://datatracker.ietf.org/doc/html/rfc7766) requires both transports.

[[systems/networks/5-application/HTTP|HTTP]]/1.1 and HTTP/2 run over TCP because a page must arrive complete. [HTTP/3](https://www.rfc-editor.org/rfc/rfc9114) runs over QUIC, which implements reliability, congestion control and independent streams over UDP, so one lost packet does not stall every stream ([[systems/networks/5-application/quic-http2-http3|QUIC, HTTP/2, and HTTP/3]]). Choosing UDP moves the guarantees an application needs into the application or its library, the placement that [[systems/research/networking/end-to-end-arguments-in-sys-design|End-to-End Arguments in System Design]] argues for.

## Related notes

- [[systems/networks/5-application/HTTP|HTTP]]
- [[systems/networks/5-application/DNS|DNS]]
- [[systems/networks/5-application/CDNs|content delivery networks]]
- [[systems/networks/4-transport/transport-overview|transport layer overview]]
- [[systems/research/networking/end-to-end-arguments-in-sys-design|End-to-End Arguments in System Design]]
