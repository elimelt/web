---
title: Address Resolution Protocol (ARP)
aliases:
  - networks/3-network/ARP
category: Networks
tags:
  - networks
  - arp
  - discovery-protocols
  - link-layer
date: 2024-02-23
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: The mapping of IP addresses to MAC addresses on a local network by ARP, covering the ARP table and the exchange of a broadcast request and a unicast reply.
sources:
  - title: "RFC 826: An Ethernet Address Resolution Protocol"
    url: https://datatracker.ietf.org/doc/html/rfc826
    type: rfc
  - title: "Computer Networks: A Systems Approach"
    url: https://book.systemsapproach.org/
    type: textbook
  - title: "RFC 4861: Neighbor Discovery for IP version 6"
    url: https://datatracker.ietf.org/doc/html/rfc4861
    type: rfc
  - title: "Linux kernel: net/ipv4/arp.c"
    url: https://github.com/torvalds/linux/blob/master/net/ipv4/arp.c
    type: code
  - title: "Linux kernel: IP sysctl documentation (neigh and arp_* settings)"
    url: https://docs.kernel.org/networking/ip-sysctl.html
    type: docs
---

The Address Resolution Protocol (ARP, [RFC 826](https://datatracker.ietf.org/doc/html/rfc826)) maps an IPv4 address to the MAC address of the interface on the local link that holds it, so that a host can address the link-layer frame that carries an IP packet. Hosts cache the mappings in an ARP table, which they fill by broadcasting requests and receiving unicast replies.

## Core idea

IP forwarding determines which machine on the local network should receive the packet, and ARP supplies the link-layer address the frame needs to reach it (see [[systems/networks/3-network/internetworking|internetworking]] for the forwarding side). If the destination is on the host's own subnet, the host resolves the destination's IP address. Otherwise it resolves the IP address of its default gateway and sends the frame there, leaving the destination IP in the packet header unchanged. A host at 10.0.0.2/24 sending to 198.51.100.7 therefore sends an ARP request for its router (say 10.0.0.1), never for 198.51.100.7.

ARP runs directly over the link layer (EtherType `0x0806` on Ethernet) and uses no servers or routers. It could not depend on them, since a host needs ARP before it can communicate with anything by IP.

ARP is one example of a discovery protocol, meaning a protocol for finding devices on a network. Zeroconf, which Apple implements as Bonjour, is another. Discovery protocols send to a broadcast or link-local multicast address, because a device whose unicast address is not yet known can only be reached through a group address it already listens on. ARP uses broadcast; Zeroconf's service discovery uses multicast DNS.

The figure shows the origin of each field of an outgoing frame. The NIC provides the source MAC, ARP provides the destination MAC, and [[systems/networks/3-network/DHCP|DHCP]] assigned the host's own IP address.

![Where each header field of an outgoing packet comes from](ARP-packet.png)

## ARP table

Each host caches the mappings it has learned in an ARP table held in memory. Entries expire, so a mapping that changes, such as an IP address moved to another machine, is eventually relearned. On Linux an entry that has not been confirmed for a randomized 15 to 45 seconds (`base_reachable_time`, 30 s by default, scaled by a random factor of 0.5 to 1.5) becomes stale, and the kernel revalidates it the next time it sends to that address. The table can be inspected with:

```bash
ip neigh show   # Linux (iproute2)
arp -a          # macOS, BSD, Windows, and Linux with net-tools
```

## ARP request

When a device has a packet for another device on the same network, it first checks its ARP table for the destination IP. On a miss, it broadcasts an ARP request to the MAC address `FF:FF:FF:FF:FF:FF`, asking who owns the destination IP. Linux holds the outgoing packet in a small per-address queue (bounded by `unres_qlen_bytes`) until the reply arrives.

The request is a 28-byte ARP message. For host A (10.0.0.2) asking for 10.0.0.9 over Ethernet, its fields are:

| Field | Bytes | Value |
|---|---|---|
| Hardware type | 2 | 1 (Ethernet) |
| Protocol type | 2 | `0x0800` (IPv4) |
| Hardware address length | 1 | 6 |
| Protocol address length | 1 | 4 |
| Opcode | 2 | 1 (request) |
| Sender hardware address | 6 | A's MAC |
| Sender protocol address | 4 | 10.0.0.2 |
| Target hardware address | 6 | all zeros (unknown) |
| Target protocol address | 4 | 10.0.0.9 |

With the 14-byte Ethernet header the frame is 42 bytes, which the sender pads to Ethernet's 60-byte minimum (64 bytes with the frame check sequence).

## ARP reply

The request reaches every node on the link, but only some nodes act on it. Every node with an entry for the sender's IP refreshes it. The node that owns the requested IP (C, at 10.0.0.9) also adds A's mapping to its own table, since the sender fields of the request carry it, and then replies. The reply uses opcode 2, puts C's MAC and IP in the sender fields and A's in the target fields, and is sent unicast to A's MAC. All other nodes drop the request.

In the full exchange the request is broadcast to the link and the reply is unicast back:

```mermaid
sequenceDiagram
    participant A as Host A (10.0.0.2, wants MAC for 10.0.0.9)
    participant B as Host B (10.0.0.5)
    participant C as Host C (10.0.0.9)

    Note over A,C: Request is broadcast to FF:FF:FF:FF:FF:FF
    A->>B: ARP request: who has 10.0.0.9?
    A->>C: ARP request: who has 10.0.0.9?
    Note over B: Not my IP, drop
    Note over C: Cache A's mapping
    C-->>A: ARP reply (unicast): 10.0.0.9 is at C's MAC
    Note over A: Cache the mapping in the ARP table
```

## Spoofing and IPv6

ARP has no authentication. Any host on the link can send a reply, or a gratuitous ARP (a packet whose sender and target IP are both the sender's own address, normally used to announce an address after failover), that claims another host's IP address. Receivers that already hold an entry for that IP overwrite it. A host that claims the gateway's IP this way receives the other hosts' off-link traffic, an attack called ARP spoofing or cache poisoning. Linux by default does not create new entries from unsolicited ARP packets (`arp_accept=0`) but still updates existing ones. Defenses sit outside the protocol, such as static entries or switches that check ARP packets against known address bindings.

IPv6 does not use ARP. Its [Neighbor Discovery Protocol](https://datatracker.ietf.org/doc/html/rfc4861) performs the same resolution with ICMPv6 Neighbor Solicitation and Advertisement messages. A solicitation goes to a solicited-node multicast address derived from the low 24 bits of the target address, so it reaches only the few hosts listening on that group.

## Related notes

- [[systems/networks/3-network/internetworking|internetworking]]
- [[systems/networks/3-network/DHCP|DHCP]]
