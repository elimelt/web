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
description: "Which section of Peterson and Davie's free textbook goes with which networking note, and what the note adds to it or does differently."
sources:
  - title: "Computer Networks: A Systems Approach"
    url: https://book.systemsapproach.org/
    type: textbook
---

Larry Peterson and Bruce Davie's *Computer Networks: A Systems Approach* is the textbook behind many of the [networking notes](/systems/networks). All of it can be read [free online](https://book.systemsapproach.org/index.html).

The book takes you through a whole layer in order. A note takes one idea out of it and has you try it. So read the book's section if a layer is new to you, and the note when you want to see a rule at work, or see it fail.

| Section of the book | Notes here, and what they add or do differently |
| --- | --- |
| [1.4 Software](https://book.systemsapproach.org/foundation/software.html) | [Socket reference](/systems/networks/sockets): the book's client and server, in C and in Python, with what a returned call doesn't tell you and what every error means |
| [1.5 Performance](https://book.systemsapproach.org/foundation/performance.html) | [The physical layer](/systems/networks/0-foundation/2-physical-layer), [Performance](/systems/networks/0-foundation/3-performance): a photo crosses several links, and a formula for new TCP connections is checked against transfers timed on Linux |
| [2.2 Encoding](https://book.systemsapproach.org/direct/encoding.html) | [Coding and modulation](/systems/networks/1-physical/coding-and-modulation): Manchester drawn the other way up, as Ethernet has it, so that a 1 rises, and then scrambling and radio |
| [2.3 Framing](https://book.systemsapproach.org/direct/framing.html) | [Framing](/systems/networks/2-direct-links/framing): how many messages one flipped bit costs under each method, and one method more, COBS |
| [2.4 Error Detection](https://book.systemsapproach.org/direct/error.html) | [Error detection and correction](/systems/networks/2-direct-links/errors): you fool the checksum, then try the CRC, and see how a code can repair |
| [2.5 Reliable Transmission](https://book.systemsapproach.org/direct/reliable.html) | [Automatic repeat request](/systems/networks/2-direct-links/retransmission): the same example link, and one rule that gives the window limits of both Go-Back-N and Selective Repeat |
| [2.6 Multi-Access Networks](https://book.systemsapproach.org/direct/ethernet.html) | [Multiple access](/systems/networks/2-direct-links/multiple-access): how a station can guess the number of its rivals, and why the one that wins keeps winning |
| [2.7 Wireless Networks](https://book.systemsapproach.org/direct/wireless.html) | [Wireless](/systems/networks/2-direct-links/wireless): when asking before you send is worth the time |
| [3.1 Switching Basics](https://book.systemsapproach.org/internetworking/switching.html) | [Networking services](/systems/networks/3-network/networking-services): a router is restarted under both designs, and then one that translates addresses, as at home |
| [3.2 Switched Ethernet](https://book.systemsapproach.org/internetworking/ethernet.html) | [Switched Ethernet](/systems/networks/2-direct-links/switching), [Motivation](/systems/networks/3-network/motivation): a broadcast storm and the spanning tree's delays, recorded on Linux bridges, and how large one Ethernet could get |
| [3.3 Internet (IP)](https://book.systemsapproach.org/internetworking/basic-ip.html) | [Internetworking](/systems/networks/3-network/internetworking), [ARP](/systems/networks/3-network/ARP), [DHCP](/systems/networks/3-network/DHCP), [ICMP](/systems/networks/3-network/ICMP): fast lookup in a real table of routes, a forged ARP reply, a DHCP server that stays away, and `traceroute` |
| [3.4 Routing](https://book.systemsapproach.org/internetworking/routing.html) | [Routing](/systems/networks/3-network/routing): the same failure under RIP and OSPF, step by step |
| [4.1 Global Internet](https://book.systemsapproach.org/scaling/global.html) | [The global Internet](/systems/networks/3-network/global-internet), [BGP](/systems/networks/3-network/BGP): one real route, and the money that decides who hears of it |
| [5.1 Simple Demultiplexor (UDP)](https://book.systemsapproach.org/e2e/udp.html) | [UDP](/systems/networks/4-transport/UDP), [Transport layer overview](/systems/networks/4-transport/transport-overview): you damage a datagram and see who notices, and a few lines ask again when no answer comes |
| [5.2 Reliable Byte Stream (TCP)](https://book.systemsapproach.org/e2e/tcp.html) | [TCP](/systems/networks/4-transport/TCP), [Flow control](/systems/networks/4-transport/flow-control): a recorded connection with two losses to find, and what Linux does when you ask it for a buffer |
| [6.3 TCP Congestion Control](https://book.systemsapproach.org/congestion/tcpcc.html) | [TCP](/systems/networks/4-transport/TCP), [ACK clocking](/systems/networks/4-transport/ACK-clocking): you run the window yourself, and see how the slowest link sets the pace |
| [9.1 Traditional Applications](https://book.systemsapproach.org/applications/traditional.html) | [HTTP](/systems/networks/5-application/HTTP): a server you write to by hand, and five ways to load a page, timed |
| [9.3 Infrastructure Applications](https://book.systemsapproach.org/applications/infrastructure.html) | [DNS](/systems/networks/5-application/DNS): you are the resolver, and not every reply can be trusted |
| [9.4 Overlay Networks](https://book.systemsapproach.org/applications/overlays.html) | [CDNs](/systems/networks/5-application/CDNs): where to put a server, and what its copies are filed under. The rest of the section has no note here |

Some notes rest on papers, standards and source code instead: [network components and protocols](/systems/networks/0-foundation/1-network-components-and-protocols), [information theory](/systems/networks/0-foundation/information-theory), [QUIC, HTTP/2 and HTTP/3](/systems/networks/5-application/quic-http2-http3) and the series on [the Linux network stack](/systems/networks/linux-stack).
