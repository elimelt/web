---
title: Border Gateway Protocol (BGP)
aliases:
  - networks/3-network/BGP
category: Networks
tags:
  - networks
  - bgp
  - routing
  - autonomous-systems
  - policy-routing
date: 2024-02-23
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Routing between autonomous systems with BGP, covering AS types, the path vector mechanism, customer, provider and peer relationships, and the export and selection rules they imply, with a worked example.
sources:
  - title: "RFC 4271: A Border Gateway Protocol 4 (BGP-4)"
    url: https://datatracker.ietf.org/doc/html/rfc4271
    type: rfc
  - title: "Computer Networks: A Systems Approach"
    url: https://book.systemsapproach.org/
    type: textbook
  - title: "Gao and Rexford, Stable Internet Routing Without Global Coordination (IEEE/ACM ToN, 2001)"
    url: https://www.cs.princeton.edu/~jrex/papers/ton01-stable.pdf
    type: paper
  - title: "Gao, On Inferring Autonomous System Relationships in the Internet (IEEE/ACM ToN, 2001)"
    url: https://doi.org/10.1109/90.974527
    type: paper
---

The Border Gateway Protocol (BGP, [RFC 4271](https://datatracker.ietf.org/doc/html/rfc4271)) is the inter-domain routing protocol of the internet. It exchanges reachability information between autonomous systems as paths of ASes, and each AS selects and exports routes according to its own policy rather than by minimizing a link cost.

In practice an AS's policy follows its business relationships with its neighbors, each of which is a customer, a provider or a peer.

## Core idea

The internet is a graph of interconnected autonomous systems (ASes). Each AS is administered independently, handles routing within itself, and has an AS number (ASN). See [[systems/networks/3-network/global-internet|the global Internet]] for why the internet is organized this way.

To an AS, traffic is of two kinds. Transit traffic passes through the AS on its way somewhere else. Local traffic starts or ends at a device inside the AS. The distinction yields three types of AS:

- **Stub AS**: has one connection to another AS and carries only local traffic.
- **Multihomed AS**: connects to more than one other AS but does not carry transit traffic.
- **Transit AS**: connects to more than one other AS and carries both local and transit traffic.

```mermaid
flowchart TD
    T1[Transit AS] ---|peer to peer| T2[Transit AS]
    M[Multihomed AS] -->|customer of| T1
    M -->|customer of| T2
    S[Stub AS] -->|customer of| T1

    style T1 fill:#e3f2fd
    style T2 fill:#e3f2fd
    style M fill:#e8f5e9
    style S fill:#e8f5e9
```

Intra-domain protocols such as OSPF and RIP ([[systems/networks/3-network/routing|routing]]) minimize a cost metric. BGP has no cost metric to minimize, since cost is not well defined across independently run ASes.

## Mechanism

Each AS has one or more border routers that handle ingress and egress traffic. It also has at least one BGP speaker that exchanges routing information with other ASes. Border routers and BGP speakers are often the same device, but they need not be. Sessions between ASes are external BGP (eBGP); sessions within an AS are internal BGP (iBGP).

A BGP route is a prefix, a block of addresses such as `203.0.113.0/24`, together with attributes. The main attribute is the AS_PATH, the sequence of ASes the advertisement has passed through; an AS prepends its own ASN when it advertises a route to another AS. BGP is therefore a path vector protocol: an advertisement carries the whole path rather than a next hop and a cost. An AS discards any received route whose path contains its own ASN, since using it would form a loop, and the full path lets an AS apply policy to every AS a packet would cross.

Speakers connect over TCP port 179. OPEN starts a session, UPDATE advertises and withdraws routes, KEEPALIVE shows an idle session is alive, and NOTIFICATION reports an error and closes the session. A speaker is never obligated to advertise a route; when it does, it advertises the one route it selected for that prefix. If a speaker hears nothing from a neighbor within the negotiated hold time (RFC 4271 suggests 90 s, with keepalives every 30 s), it closes the session, discards the routes learned from that neighbor, and withdraws or replaces any of them it had advertised to others.

## Relationships between ASes

Two neighboring ASes are either customer and provider or peers:

- **Customer and provider**: the customer pays the provider to carry its traffic to and from the rest of the internet.
- **Peers**: two ASes exchange traffic between their customers without payment.

The relationship determines which routes an AS exports to each neighbor. Carrying traffic toward a customer earns revenue, while carrying a peer's or provider's traffic over a peer or provider route earns nothing:

| Route learned from | To a customer | To a peer | To a provider |
| --- | --- | --- | --- |
| Customer, or own prefix | yes | yes | yes |
| Peer | yes | no | no |
| Provider | yes | no | no |

Under these rules every AS path is valley-free ([Gao, 2001](https://doi.org/10.1109/90.974527)): it climbs zero or more customer-to-provider links, crosses at most one peer link, then descends zero or more provider-to-customer links. A path that dipped to a customer and climbed back up would have that customer carry transit traffic without payment.

## Route selection

Among several routes to the same prefix, an AS prefers a customer route to a peer route and a peer route to a provider route (customer routes earn money, peer routes carry no charge, and provider routes cost money). Operators encode this ranking in the LOCAL_PREF attribute, the degree of preference RFC 4271 compares before any tie-breaker. Among routes with equal LOCAL_PREF the shortest AS_PATH wins; later tie-breakers include the lowest interior cost to the exit point.

As an example, AS 64500 is multihomed to providers AS 64501 and AS 64502 and announces `203.0.113.0/24`. AS 64510 buys transit from AS 64502 and sells it to AS 64503, which sells it to AS 64501.

```mermaid
flowchart BT
    S["AS 64500: 203.0.113.0/24"] -->|customer of| A[AS 64501]
    S -->|customer of| B[AS 64502]
    A -->|customer of| C[AS 64503]
    C -->|customer of| X[AS 64510]
    X -->|customer of| B
```

AS 64510 learns two routes to the prefix: `64503 64501 64500` from its customer and `64502 64500` from its provider. It selects the customer route although it is one AS longer, because the relationship is compared before path length. It also exports that route to its provider AS 64502. If the link to AS 64503 failed, AS 64510 would fall back to the provider route and withdraw the prefix from AS 64502, since provider routes are not exported to providers.

Because policies are local, BGP is not guaranteed to converge; some combinations of policies make routes oscillate indefinitely. [Gao and Rexford](https://www.cs.princeton.edu/~jrex/papers/ton01-stable.pdf) proved that it converges, even after links or ASes fail, if every AS prefers customer routes over peer and provider routes, follows the export rules above, and no AS is indirectly its own provider.

## Related notes

- [[systems/networks/3-network/routing|routing]]
- [[systems/networks/3-network/global-internet|the global Internet]]
