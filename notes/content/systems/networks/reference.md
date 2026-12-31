---
title: Computer Networks, a Systems Approach
aliases:
  - networks/reference
category: Networks
tags:
  - network-architecture
date: 2024-03-26
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: "Which section of Peterson and Davie's free networking textbook corresponds to which note, and what each note adds."
sources:
  - title: "Computer Networks: A Systems Approach"
    url: https://book.systemsapproach.org/
    type: textbook
---

Many of the [networking notes](/systems/networks) follow *Computer Networks: A Systems Approach* by Larry Peterson and Bruce Davie, which is [free online](https://book.systemsapproach.org/index.html). The book covers each layer in full, and a note covers one topic from it with an example or a figure. For a layer that is new to you, read the book's section first.

| Section of the book | Notes, and what they add or do differently |
| --- | --- |
| [1.4 Software](https://book.systemsapproach.org/foundation/software.html) | [Socket reference](/systems/networks/sockets): the book's client and server in C and Python, what each call's return doesn't show, and a table of errors and their causes |
| [1.5 Performance](https://book.systemsapproach.org/foundation/performance.html) | [The physical layer](/systems/networks/0-foundation/2-physical-layer), [Performance](/systems/networks/0-foundation/3-performance): the delays of a photo sent over several links, and a formula for new TCP connections checked against transfers timed on Linux |
| [2.2 Encoding](https://book.systemsapproach.org/direct/encoding.html) | [Coding and modulation](/systems/networks/1-physical/coding-and-modulation): Manchester coding with Ethernet's polarity (a 1 is a rising edge), the opposite of the book's; also scrambling and radio modulation |
| [2.3 Framing](https://book.systemsapproach.org/direct/framing.html) | [Framing](/systems/networks/2-direct-links/framing): how many messages one flipped bit destroys under each method, and an additional method, COBS |
| [2.4 Error Detection](https://book.systemsapproach.org/direct/error.html) | [Error detection and correction](/systems/networks/2-direct-links/errors): changes that the checksum misses, the same changes under a CRC, and codes that correct errors |
| [2.5 Reliable Transmission](https://book.systemsapproach.org/direct/reliable.html) | [Automatic repeat request](/systems/networks/2-direct-links/retransmission): the book's example link, and one rule that gives the window limits of both Go-Back-N and Selective Repeat |
| [2.6 Multi-Access Networks](https://book.systemsapproach.org/direct/ethernet.html) | [Multiple access](/systems/networks/2-direct-links/multiple-access): how a station can estimate the number of contending stations, and the capture effect |
| [2.7 Wireless Networks](https://book.systemsapproach.org/direct/wireless.html) | [Wireless](/systems/networks/2-direct-links/wireless): for which frames RTS/CTS is worth its overhead |
| [3.1 Switching Basics](https://book.systemsapproach.org/internetworking/switching.html) | [Networking services](/systems/networks/3-network/networking-services): the effect of a router restart on datagrams, virtual circuits and address translation (NAT) |
| [3.2 Switched Ethernet](https://book.systemsapproach.org/internetworking/ethernet.html) | [Switched Ethernet](/systems/networks/2-direct-links/switching), [Motivation](/systems/networks/3-network/motivation): a broadcast storm and the spanning tree's delays, recorded on Linux bridges, and the limits on the size of one Ethernet |
| [3.3 Internet (IP)](https://book.systemsapproach.org/internetworking/basic-ip.html) | [Internetworking](/systems/networks/3-network/internetworking), [ARP](/systems/networks/3-network/ARP), [DHCP](/systems/networks/3-network/DHCP), [ICMP](/systems/networks/3-network/ICMP): fast lookup in a real routing table, a forged ARP reply, an unavailable DHCP server, and `traceroute` |
| [3.4 Routing](https://book.systemsapproach.org/internetworking/routing.html) | [Routing](/systems/networks/3-network/routing): the same link failure under RIP and OSPF, step by step |
| [4.1 Global Internet](https://book.systemsapproach.org/scaling/global.html) | [The global Internet](/systems/networks/3-network/global-internet), [BGP](/systems/networks/3-network/BGP): one real route, and how payment between networks decides where a route is announced |
| [5.1 Simple Demultiplexor (UDP)](https://book.systemsapproach.org/e2e/udp.html) | [UDP](/systems/networks/4-transport/UDP), [Transport layer overview](/systems/networks/4-transport/transport-overview): the effect of changing any byte of a recorded datagram, and retries for lost answers |
| [5.2 Reliable Byte Stream (TCP)](https://book.systemsapproach.org/e2e/tcp.html) | [TCP](/systems/networks/4-transport/TCP), [Flow control](/systems/networks/4-transport/flow-control): a recorded connection with two losses, and receive buffer sizes on Linux |
| [6.3 TCP Congestion Control](https://book.systemsapproach.org/congestion/tcpcc.html) | [TCP](/systems/networks/4-transport/TCP), [ACK clocking](/systems/networks/4-transport/ACK-clocking): the congestion window set by hand and compared with Reno and CUBIC, and how the slowest link paces the sender |
| [9.1 Traditional Applications](https://book.systemsapproach.org/applications/traditional.html) | [HTTP](/systems/networks/5-application/HTTP): requests written by hand, and timings for five ways to load a page |
| [9.3 Infrastructure Applications](https://book.systemsapproach.org/applications/infrastructure.html) | [DNS](/systems/networks/5-application/DNS): the resolver's steps one at a time, and which parts of a reply it can trust |
| [9.4 Overlay Networks](https://book.systemsapproach.org/applications/overlays.html) | [CDNs](/systems/networks/5-application/CDNs): where to place an edge server, and cache keys. No note covers the rest of the section |

Some notes are based on papers, standards and source code instead: [network components and protocols](/systems/networks/0-foundation/1-network-components-and-protocols), [information theory](/systems/networks/0-foundation/information-theory), [QUIC, HTTP/2 and HTTP/3](/systems/networks/5-application/quic-http2-http3) and the series on [the Linux network stack](/systems/networks/linux-stack).
