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

Larry Peterson and Bruce Davie's *Computer Networks: A Systems Approach* is the textbook that most of the [networking notes](/systems/networks) lean on. All of it can be read [free online](https://book.systemsapproach.org/index.html).

The book takes you through a whole layer in order. A note takes one idea out of it and has you try it. So read the book's section if a layer is new to you, and the note when you want to see a rule at work, or see it fail.

| Section of the book | Notes here | Where they go further, or differ |
| --- | --- | --- |
| [1.4 Software](https://book.systemsapproach.org/foundation/software.html) | [Socket reference](/systems/networks/sockets) | Adapts the book's client and server, in C and Python, and adds what a call that succeeds still doesn't tell you, and what every error means |
| [1.5 Performance](https://book.systemsapproach.org/foundation/performance.html) | [The physical layer](/systems/networks/0-foundation/2-physical-layer), [Performance](/systems/networks/0-foundation/3-performance) | Follow one message across several links, and check a formula for new TCP connections against transfers timed on Linux |
| [2.2 Encoding](https://book.systemsapproach.org/direct/encoding.html) | [Coding and modulation](/systems/networks/1-physical/coding-and-modulation) | Draws Manchester the other way up, as Ethernet does: a 1 rises. Goes on to scrambling and radio |
| [2.3 Framing](https://book.systemsapproach.org/direct/framing.html) | [Framing](/systems/networks/2-direct-links/framing) | Flips every bit once under each method and counts the messages lost. Adds COBS |
| [2.4 Error detection](https://book.systemsapproach.org/direct/error.html) | [Error detection and correction](/systems/networks/2-direct-links/errors) | Has you fool the checksum and the CRC, damages captured packets to see what gets past, and ends with a code that repairs |
| [2.5 Reliable transmission](https://book.systemsapproach.org/direct/reliable.html) | [Automatic repeat request](/systems/networks/2-direct-links/retransmission) | Takes the same example link, and gets the window limits of Go-Back-N and Selective Repeat from one rule |
| [2.6 Ethernet](https://book.systemsapproach.org/direct/ethernet.html) | [Multiple access](/systems/networks/2-direct-links/multiple-access) | Asks how a station can guess the number of its rivals, and why the one that wins keeps winning |
| [2.7 Wireless networks](https://book.systemsapproach.org/direct/wireless.html) | [Wireless](/systems/networks/2-direct-links/wireless) | Works out when asking before you send is worth the time |
| [3.1 Switching basics](https://book.systemsapproach.org/internetworking/switching.html) | [Networking services](/systems/networks/3-network/networking-services) | Restarts a router under both designs, and then a router that translates addresses, as at home |
| [3.2 Switched Ethernet](https://book.systemsapproach.org/internetworking/ethernet.html) | [Switched Ethernet](/systems/networks/2-direct-links/switching), [Motivation](/systems/networks/3-network/motivation) | Record a broadcast storm and the spanning tree's delays on Linux bridges, and ask how large one Ethernet could get |
| [3.4 Routing](https://book.systemsapproach.org/internetworking/routing.html) | [Routing](/systems/networks/3-network/routing) | Runs the same failure under RIP and OSPF, step by step |
| [4.1 Global Internet](https://book.systemsapproach.org/scaling/global.html) | [The global Internet](/systems/networks/3-network/global-internet), [BGP](/systems/networks/3-network/BGP) | Read a real route, and follow the money that decides who hears of it |
| [5.1 UDP](https://book.systemsapproach.org/e2e/udp.html) | [UDP](/systems/networks/4-transport/UDP), [Transport layer overview](/systems/networks/4-transport/transport-overview) | Let you damage a datagram and see who notices, and add the few lines that ask again when no answer comes |

The book also covers the subjects of these notes, but they follow no one section of it, so look in its table of contents: [internetworking](/systems/networks/3-network/internetworking), [ARP](/systems/networks/3-network/ARP), [DHCP](/systems/networks/3-network/DHCP), [ICMP](/systems/networks/3-network/ICMP), [TCP](/systems/networks/4-transport/TCP), [flow control](/systems/networks/4-transport/flow-control), [DNS](/systems/networks/5-application/DNS), [HTTP](/systems/networks/5-application/HTTP) and [CDNs](/systems/networks/5-application/CDNs).

Others rest on papers, standards and source code instead: [information theory](/systems/networks/0-foundation/information-theory), [QUIC, HTTP/2 and HTTP/3](/systems/networks/5-application/quic-http2-http3) and the series on [the Linux network stack](/systems/networks/linux-stack).
