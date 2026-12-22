---
title: Motivation behind the Network Layer
aliases:
  - networks/3-network/motivation
category: Networks
tags:
  - networks
  - network-layer
  - link-layer
  - routing
  - forwarding
  - icmp
  - bgp
date: 2024-02-16
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Why switched link layer networks do not extend to an internet, what the network layer adds to make one, and how routing differs from forwarding, with an index of the other network layer notes.
sources:
  - title: "Computer Networks: A Systems Approach, 3.2 Switched Ethernet"
    url: https://book.systemsapproach.org/internetworking/ethernet.html
    type: textbook
  - title: "Computer Networks: A Systems Approach, 3.4 Routing"
    url: https://book.systemsapproach.org/internetworking/routing.html
    type: textbook
  - title: "UW CSE 461 (23au), Network Layer slides"
    url: https://courses.cs.washington.edu/courses/cse461/23au/slides/9-network.pdf
    type: lecture
  - title: "Huston, BGP in 2025 (APNIC blog, January 2026)"
    url: https://blog.apnic.net/2026/01/08/bgp-in-2025/
    type: article
---

Why not join every host on the Internet with switches? Switches can join hosts into a single network, but that network does not grow to the size of the Internet, cannot span different link technologies, and gives little control over the paths traffic takes.

The network layer answers those limits with hierarchical addresses, a common packet format (IP) and routing, which together deliver packets between hosts that may sit on different networks, each built from its own link layer technology.

## Shortcomings of the link layer

- **Scale**: a switch keeps one forwarding entry per host address it has learned. It floods broadcast frames, and frames for unknown destinations, out of every port. MAC addresses are flat identifiers that carry no information about where a host is attached, so the entries for neighboring hosts cannot be merged into one. Table size and broadcast traffic both grow with the number of hosts.
- **One technology**: a switch can join Ethernet and 802.11 networks because they share a header format and 48-bit addresses. It cannot join networks whose addressing and framing differ, such as an Ethernet LAN and a cellular link.
- **Little traffic control**: switches forward along a single spanning tree. Links outside the tree carry no traffic until a failure forces a new tree, and frames cannot take another path to avoid congestion or to lower cost.

## Network layer approach

- **Scaling**: addresses are hierarchical. An IP address is a network prefix followed by a host part, so a router outside that network keeps one entry for the whole prefix. A /16 prefix covers 65,536 addresses with one entry. In January 2026 the IPv4 default-free routing table held about 1.05 million prefixes spanning about 3.1 billion addresses, an average of roughly 3,000 addresses per entry ([Huston](https://blog.apnic.net/2026/01/08/bgp-in-2025/)).
- **Heterogeneity**: IP is the one packet format every network carries. A link technology joins the Internet by defining how it carries IP packets between neighboring nodes.
- **Bandwidth control**: routing computes lowest-cost paths over the whole topology, and IP leaves room for quality of service (QoS). Congestion control itself runs end to end in the transport layer (TCP). Routers contribute by dropping or marking packets when their queues fill.

## Routing vs. forwarding

**Forwarding** is the per-packet action at one router. The router looks up the destination address in the forwarding table and sends the packet to the next hop that the table names.

Forwarding has to keep up with the link rate. A 100 Gb/s Ethernet port receiving minimum-size frames (64 bytes plus 20 bytes of preamble and inter-frame gap, 672 bits) delivers 148.8 million packets per second, about 6.7 ns per packet. High-speed routers therefore implement forwarding in hardware.

**Routing** is the process by which forwarding tables are built. Routers exchange information about links and reachable prefixes and run a distributed algorithm to choose paths. Routing is network-wide, runs in software when the topology or policy changes, and can take seconds or longer to settle.

The two functions are also called the data plane (forwarding) and the control plane (routing).

## Network layer topics

- Network service models, datagrams and virtual circuits: [[systems/networks/3-network/networking-services|networking services]]
- IP, addressing, and forwarding by longest prefix match: [[systems/networks/3-network/internetworking|internetworking]]
- The helper protocols: [[systems/networks/3-network/ARP|ARP]] and [[systems/networks/3-network/DHCP|DHCP]]
- Errors and diagnostics: [[systems/networks/3-network/ICMP|ICMP]]
- Routing algorithms: [[systems/networks/3-network/routing|routing]]
- Scaling routing to the world: [[systems/networks/3-network/global-internet|the global Internet]] and [[systems/networks/3-network/BGP|BGP]]
