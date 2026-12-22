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
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: How ARP maps an IP address to the MAC address of a machine on the local network, keeping the answers in an ARP table that it fills with a broadcast request and a unicast reply.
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

A host at 10.0.0.2/24 has a packet for 198.51.100.7. The IP header carries that address, but the Ethernet frame around the packet needs a destination MAC address.

IP forwarding, described in [[systems/networks/3-network/internetworking|internetworking]], decides which machine on the local network should receive the frame. If the destination is on the host's own subnet, that machine is the destination. Otherwise it is the default gateway, and the destination IP in the packet header stays unchanged. 198.51.100.7 is off the subnet, so the host needs the MAC address of its router (say 10.0.0.1) and never asks about 198.51.100.7.

To learn the router's MAC address, the host uses the Address Resolution Protocol (ARP, [RFC 826](https://datatracker.ietf.org/doc/html/rfc826)), which maps an IPv4 address to the MAC address of the interface on the local link that holds it. Hosts cache the mappings in an ARP table, which they fill by broadcasting requests and receiving unicast replies.

ARP runs directly over the link layer (EtherType `0x0806` on Ethernet) and uses no servers or routers. It could not depend on them, since a host needs ARP before it can communicate with anything by IP.

ARP is one example of a discovery protocol, meaning a protocol for finding devices on a network. Zeroconf, which Apple implements as Bonjour, is another. Discovery protocols send to a broadcast or link-local multicast address, because a device whose unicast address is not yet known can only be reached through a group address it already listens on. ARP uses broadcast; Zeroconf's service discovery uses multicast DNS.

The figure shows the origin of each field of an outgoing frame. The NIC provides the source MAC and ARP provides the destination MAC. [[systems/networks/3-network/DHCP|DHCP]] assigned the host's own IP address.

![Where each header field of an outgoing packet comes from](ARP-packet.png)

## ARP table

Each host caches the mappings it has learned in an ARP table held in memory. Entries expire, so a mapping that changes, such as an IP address moved to another machine, is eventually relearned.

On Linux an entry that has not been confirmed for a randomized 15 to 45 seconds becomes stale. The interval is `base_reachable_time`, 30 s by default, scaled by a random factor of 0.5 to 1.5. The kernel revalidates a stale entry the next time it sends to that address. The table can be inspected with:

```bash
ip neigh show   # Linux (iproute2)
arp -a          # macOS, BSD, Windows, and Linux with net-tools
```

## ARP request

A device with a packet for another device on the same network first looks up the destination IP in its ARP table. On a miss, it broadcasts an ARP request to the MAC address `FF:FF:FF:FF:FF:FF`, asking who owns the destination IP. Linux holds the outgoing packet in a small per-address queue (bounded by `unres_qlen_bytes`) until the reply arrives.

The request is a 28-byte ARP message. For host A (10.0.0.2) asking for 10.0.0.9 over Ethernet, its fields hold:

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

With the 14-byte Ethernet header the frame is 42 bytes. The sender pads it to Ethernet's 60-byte minimum (64 bytes with the frame check sequence).

## ARP reply

The request reaches every node on the link. Every node with an entry for the sender's IP refreshes it.

The node that owns the requested IP (C, at 10.0.0.9) does more. It adds A's mapping to its own table, since the sender fields of the request carry it, and then replies. The reply uses opcode 2, puts C's MAC and IP in the sender fields and A's in the target fields, and goes unicast to A's MAC. All other nodes drop the request.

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

ARP has no authentication. Any host on the link can send a reply that claims another host's IP address. It can also send a gratuitous ARP, a packet whose sender and target IP are both the sender's own address, normally used to announce an address after failover. Receivers that already hold an entry for the claimed IP overwrite it.

A host that claims the gateway's IP this way receives the other hosts' off-link traffic, an attack called ARP spoofing or cache poisoning. Linux by default does not create new entries from unsolicited ARP packets (`arp_accept=0`), but it still updates existing ones. Defenses sit outside the protocol, such as static entries or switches that check ARP packets against known address bindings.

IPv6 does not use ARP. Its [Neighbor Discovery Protocol](https://datatracker.ietf.org/doc/html/rfc4861) performs the same resolution with ICMPv6 Neighbor Solicitation and Advertisement messages. A solicitation goes to a solicited-node multicast address derived from the low 24 bits of the target address, so it reaches only the few hosts listening on that group.

## Related notes

- [[systems/networks/3-network/internetworking|internetworking]]
- [[systems/networks/3-network/DHCP|DHCP]]
