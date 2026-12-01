---
title: Internet Control Message Protocol (ICMP)
aliases:
  - networks/3-network/ICMP
category: Networks
tags:
  - networks
  - icmp
  - ping
  - traceroute
  - ttl
date: 2024-02-25
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: ICMP at the network layer, covering which errors it reports, ICMP redirects, and how traceroute and ping are built on it.
sources:
  - title: "RFC 792: Internet Control Message Protocol"
    url: https://datatracker.ietf.org/doc/html/rfc792
    type: rfc
  - title: "RFC 1122: Requirements for Internet Hosts"
    url: https://datatracker.ietf.org/doc/html/rfc1122#section-3.2.2
    type: rfc
  - title: "RFC 1812: Requirements for IPv4 Routers"
    url: https://datatracker.ietf.org/doc/html/rfc1812#section-4.3
    type: rfc
  - title: "RFC 1191: Path MTU Discovery"
    url: https://datatracker.ietf.org/doc/html/rfc1191
    type: rfc
  - title: "RFC 4443: ICMPv6"
    url: https://datatracker.ietf.org/doc/html/rfc4443
    type: rfc
  - title: "traceroute(8) manual page"
    url: https://man7.org/linux/man-pages/man8/traceroute.8.html
    type: docs
  - title: "Computer Networks: A Systems Approach"
    url: https://book.systemsapproach.org/
    type: textbook
---

The Internet Control Message Protocol (ICMP, [RFC 792](https://datatracker.ietf.org/doc/html/rfc792)) is the control protocol of IPv4. ICMP messages travel inside IP datagrams (IP protocol number 1), but ICMP is specified as part of IP, and every IP implementation must support it.

IP gives the sender no feedback of its own. ICMP lets a router or the destination tell the source why a datagram was not delivered, and lets hosts send simple queries. The tools `ping` and `traceroute` are built on ICMP.

## Message format

Every ICMP message starts with an 8-bit **type**, an 8-bit **code** that refines it, and a checksum. An error message also quotes the IP header and at least the first 8 payload bytes of the datagram that caused it. For UDP and TCP those bytes include the ports, which identify the sending socket.

## Error reporting

A router that decrements a TTL to 0 (see [[systems/networks/3-network/internetworking|internetworking]]) discards the datagram and sends Time Exceeded (type 11). Destination Unreachable (type 3) uses code 0 or 1 when a router has no route to the network or host, 3 when nothing listens on the destination port, and 4 when a datagram with the Don't Fragment bit set must be fragmented. [Path MTU discovery](https://datatracker.ietf.org/doc/html/rfc1191) relies on code 4, so a firewall that drops all ICMP can stall connections that send full-size packets.

A router that drops a datagram because its queue is full sends nothing; Source Quench, meant for that case, is deprecated ([RFC 6633](https://datatracker.ietf.org/doc/html/rfc6633)). No error is sent about an ICMP error, a non-initial fragment, or a broadcast or multicast datagram ([RFC 1122 §3.2.2](https://datatracker.ietf.org/doc/html/rfc1122#section-3.2.2)), and routers rate-limit the errors they do send.

The **Redirect** message (type 5) tells a host that another router on its own network is a better first hop for a destination. If host 10.0.0.5 sends a packet to its default gateway 10.0.0.1, and that gateway forwards it to 10.0.0.2 on the same LAN, the gateway also sends the host a Redirect naming 10.0.0.2 as the next hop for that destination.

## Traceroute

`traceroute` maps a path with Time Exceeded messages. On Linux it sends three UDP datagrams per TTL to unused ports starting at 33434. A probe with TTL $n$ expires at the $n$-th router, which replies from an address of the interface it sends the reply on ([RFC 1812 §4.3.2.4](https://datatracker.ietf.org/doc/html/rfc1812#section-4.3.2.4)). The quoted UDP header identifies which probe expired, and `traceroute` times the round trip with its own clock. At the destination nothing listens on the port, so the host answers Port Unreachable and `traceroute` stops. Windows `tracert` uses Echo Requests instead.

```mermaid
sequenceDiagram
    participant S as Source
    participant R1 as Router 1
    participant R2 as Router 2
    participant D as Destination

    S->>R1: UDP probe, TTL 1
    Note over R1: TTL hits 0, drop
    R1-->>S: ICMP Time Exceeded (reveals Router 1)
    S->>R2: UDP probe, TTL 2 (forwarded by Router 1)
    Note over R2: TTL hits 0, drop
    R2-->>S: ICMP Time Exceeded (reveals Router 2)
    S->>D: UDP probe, TTL 3
    D-->>S: ICMP Port Unreachable (destination reached, stop)
```

A hop shown as `* * *` sent no reply in time, often because it filters ICMP. Because each probe has a different port, routers that balance load per flow may send consecutive probes down different paths; [Paris traceroute](https://paris-traceroute.net/images/imc2006.pdf) holds the flow fixed to avoid this.

## Ping

`ping` sends Echo Requests (type 8) and listens for Echo Replies (type 0). The receiver returns the request's identifier, sequence number and data unchanged. `ping` writes the send time into the data to compute the round-trip time, and gaps in the sequence numbers show loss. On Linux and macOS it sends one request per second until interrupted; Windows sends four. No reply does not mean the host is down, since many firewalls drop Echo Requests.

> [!note]- ICMPv6
> IPv6 uses ICMPv6 ([RFC 4443](https://datatracker.ietf.org/doc/html/rfc4443)), with renumbered types: Echo Request and Reply are 128 and 129, and Time Exceeded is 3. IPv6 routers never fragment, so Packet Too Big (type 2) is the only signal for path MTU discovery. Neighbor Discovery, which replaces [[systems/networks/3-network/ARP|ARP]], also runs over ICMPv6, so filtering ICMPv6 wholesale breaks basic IPv6 operation.

## Related notes

- [[systems/networks/3-network/internetworking|internetworking]]
- [[systems/networks/3-network/routing|routing]]
- [[systems/networks/3-network/ARP|ARP]]
