---
title: The Global Internet
aliases:
  - networks/3-network/global-internet
category: Networks
tags:
  - networks
  - routing
  - bgp
  - ospf
  - autonomous-systems
  - inter-domain-routing
date: 2024-02-25
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: draft
description: Why the internet is divided into autonomous systems, what an autonomous system is, and how routing within and between them bounds the routing state each router holds.
sources:
  - title: "Computer Networks: A Systems Approach"
    url: https://book.systemsapproach.org/
    type: textbook
  - title: "RFC 1930: Guidelines for creation, selection, and registration of an Autonomous System (AS)"
    url: https://datatracker.ietf.org/doc/html/rfc1930
    type: rfc
  - title: "RFC 6793: BGP Support for Four-Octet Autonomous System (AS) Number Space"
    url: https://datatracker.ietf.org/doc/html/rfc6793
    type: rfc
  - title: "Huston, BGP in 2025 (APNIC Blog, January 2026)"
    url: https://blog.apnic.net/2026/01/08/bgp-in-2025/
    type: article
---

About 78,000 autonomous systems (ASes) were visible in the IPv4 routing table in January 2026 ([Huston, 2026](https://blog.apnic.net/2026/01/08/bgp-in-2025/)). Each AS routes traffic internally with a protocol of its own choosing. Between them, the ASes exchange reachability information with one inter-domain routing protocol, [[systems/networks/3-network/BGP|BGP]], so routing in the global internet has two levels.

A single intra-domain protocol such as RIP or OSPF could not serve the whole internet ([Peterson and Davie, §4.1](https://book.systemsapproach.org/scaling/global.html)). Run across it, a link-state protocol would flood the state of every link to every router and recompute shortest paths whenever any link changed.

The networks are also run by tens of thousands of independent operators, who share no cost metric, and each operator sets its own policy for which traffic it carries.

## Structure of the internet

The internet consists of end-user sites and service providers. An end-user site, such as a home, a campus or a company, connects to one or more providers. A home network usually shares one public IP address through NAT, while a campus typically has an address block of its own.

A provider runs routers in metro areas, joined by high-capacity links, and connects to its customers and to other providers. Two connected networks are either customer and provider or peers. The relationship sets which routes each exports to the other, as described under [[systems/networks/3-network/BGP#Relationships between ASes|relationships between ASes]].

## Autonomous systems

OSPF already divides a routing domain into areas to shrink the topology each router holds ([[systems/networks/3-network/routing|routing]]). Autonomous systems apply the same principle one level up. [RFC 1930](https://datatracker.ietf.org/doc/html/rfc1930) defines an AS as "a connected group of one or more IP prefixes run by one or more network operators which has a SINGLE and CLEARLY DEFINED routing policy". Usually one organization, such as a provider or a university, runs one AS.

Each AS has an AS number (ASN), originally 16 bits and extended to 32 bits by [RFC 6793](https://datatracker.ietf.org/doc/html/rfc6793).

A site needs its own AS only when its routing policy differs from its providers', which in practice means it is multihomed. A site with one provider is routed as part of that provider's AS.

## Inter-domain routing

Inside an AS, interior routers run an intra-domain protocol, or interior gateway protocol (IGP), such as OSPF, IS-IS or RIP, with a metric the operator chooses. Border routers connect the AS to neighboring ASes and run BGP with them.

BGP carries no topology or link costs, only reachability. For each address prefix it carries the sequence of ASes through which the prefix can be reached. Costs are not comparable across ASes, so inter-domain routing seeks a loop-free path that complies with each AS's policy instead of a shortest one.

```mermaid
flowchart LR
    subgraph AS1 [AS 1: OSPF]
        A1[interior router] --- A2[interior router]
        A2 --- AB[border router]
    end

    subgraph AS2 [AS 2: RIP]
        BB[border router] --- B1[interior router]
        B1 --- B2[interior router]
    end

    AB ---|BGP| BB

```

## Routing state per router

No router holds the internal topology of another AS. What a router knows about outside destinations depends on its position.

In a stub network, such as a campus with one provider, an interior router holds routes to the campus subnets and one default route, `0.0.0.0/0`, toward the border router. Every packet for an outside destination follows it to the provider.

A border router in a large transit provider has no upstream provider to send unknown traffic to. It uses no default route and holds a route for every prefix announced in BGP. Routers that hold the full table form the default-free zone (DFZ). At the start of 2026 that table held about 1,050,000 IPv4 and 242,000 IPv6 prefixes ([Huston, 2026](https://blog.apnic.net/2026/01/08/bgp-in-2025/)). Within the provider, border routers share their BGP routes over internal BGP (iBGP), and interior routers reach the chosen exit with the IGP.

The table lists prefixes, not hosts, and [[systems/networks/3-network/internetworking#IP prefixes|CIDR]] lets a provider aggregate them. A provider that assigns `/24` blocks to 64 single-homed customers out of its own `/18` advertises one route instead of 64. A multihomed customer's prefix must stay visible through each of its providers, so it adds a separate entry to every DFZ table.

## Related notes

- [[systems/networks/3-network/BGP|BGP]]
- [[systems/networks/3-network/routing|routing]]
- [[systems/networks/3-network/internetworking|internetworking]]
