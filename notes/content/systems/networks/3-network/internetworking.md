---
title: Internetworking
aliases:
  - networks/3-network/internetworking
category: Networks
tags:
  - networks
  - internetworking
  - ip-addressing
  - forwarding
  - fragmentation
  - arp
  - icmp
  - ttl
date: 2024-02-16
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: The interconnection by IP of networks that differ in service model, addressing, and packet size, covering the IPv4 header and fragmentation, prefixes and CIDR, and datagram forwarding with longest prefix match.
sources:
  - title: "RFC 791: Internet Protocol"
    url: https://datatracker.ietf.org/doc/html/rfc791
    type: rfc
  - title: "RFC 4632: Classless Inter-domain Routing (CIDR)"
    url: https://datatracker.ietf.org/doc/html/rfc4632
    type: rfc
  - title: "RFC 1191: Path MTU Discovery"
    url: https://datatracker.ietf.org/doc/html/rfc1191
    type: rfc
  - title: "Computer Networks: A Systems Approach"
    url: https://book.systemsapproach.org/
    type: textbook
---

Internetworking is the interconnection of networks built on different technologies into a single internet. Routers join the networks and forward datagrams between them using a common protocol, IP, and a common address space.

IP requires of each constituent network only that it can carry a datagram between two attached nodes. In return it provides a global addressing scheme, in which blocks of addresses called prefixes determine how routers forward each datagram.

## How networks may differ

IP handles each difference as follows:

- **Service model** (datagrams or virtual circuits, see [[systems/networks/3-network/networking-services|networking services]]). IP assumes only best-effort datagram delivery.
- **Addressing.** Every interface gets an IP address; [[systems/networks/3-network/ARP|ARP]] maps it to the link-layer address.
- **Packet size.** A router fragments a datagram that exceeds the maximum transmission unit (MTU) of the next link (see [Fragmentation](#fragmentation)).
- **Quality of service** (priorities). The Differentiated Services header field marks a priority class, but IP guarantees no delivery.
- **Security** (encryption, authentication). The base protocol provides neither; IPsec adds both as an option.

### Connecting datagram and virtual circuit networks

Sending a datagram across a virtual circuit (VC) network requires mapping a destination address to a VC and back. One method is to set up a VC between two routers and carry datagrams over that circuit:

```plaintext
+--------+   802.11   +--------+ <---- MPLS ----> +--------+  Ethernet  +--------+
|  host  |------------| Router |                  | Router |------------|  host  |
+--------+            +--------+ <--------------> +--------+            +--------+
 source                            VC network                           destination
```

## The IP datagram

IP's service is best effort: [RFC 791](https://datatracker.ietf.org/doc/html/rfc791) specifies no acknowledgments, retransmissions or flow control, so datagrams may be lost, duplicated or reordered. A transport protocol such as TCP adds reliability end to end.

### IPv4 header

The header format is from RFC 791.

```plaintext
<--------------------------------------- 32 bits --------------------------------------->

+---------------------+---------------------+---------------------+---------------------+
| Version |    IHL    |   Dif. Services     |         Total Length (bytes)              |
+---------------------+---------------------+---------------------+---------------------+
|              Identification               |    | DF | MF |  Fragment Offset (13 bits) |
+---------------------+---------------------+---------------------+---------------------+
|  Time to Live (TTL) | Protocol (TCP, UDP) |            Header Checksum                |
+---------------------+---------------------+---------------------+---------------------+
|                               Source IP Address (32 bits)                             |
+---------------------+---------------------+---------------------+---------------------+
|                            Destination IP Address (32 bits)                           |
+---------------------+---------------------+---------------------+---------------------+
|                                  Options (0 or more words)                            |
|                                        ....                                           |
+---------------------+---------------------+---------------------+---------------------+
|                                       Payload                                         |
|                                        ....                                           |
+---------------------+---------------------+---------------------+---------------------+
```

- **IHL** (Internet Header Length) gives the header length in 32-bit words, from 5 (20 bytes, no options) to 15 (60 bytes). **Total Length** counts header and payload in bytes, up to 65,535.
- **TTL** is decremented by every router that forwards the datagram. At 0 the router discards the datagram and sends the source an [[systems/networks/3-network/ICMP|ICMP]] Time Exceeded message, so a datagram in a routing loop cannot circulate indefinitely.
- **Protocol** identifies the payload, for example 6 for TCP and 17 for UDP.
- **Header Checksum** covers the header only. Each router recomputes it, since the TTL changes at every hop.
- **Identification**, the **DF** (Don't Fragment) and **MF** (More Fragments) flags, and **Fragment Offset** support fragmentation. The bit before DF is reserved.

### Fragmentation

A router splits a datagram larger than the next link's MTU into fragments, each a datagram with its own header and the original Identification. The Fragment Offset gives the fragment's position in the original payload in units of 8 bytes, so every fragment except the last carries a multiple of 8 payload bytes. MF is 1 on every fragment except the last. Only the destination host reassembles fragments.

> [!example] Fragmenting a 4000-byte datagram
> A datagram with a 20-byte header and 3980 bytes of payload reaches a link with a 1500-byte MTU. Each fragment can carry at most $1500 - 20 = 1480$ payload bytes, and 1480 is a multiple of 8, so the router produces three fragments, in order:
>
> | Payload | Offset | MF |
> |---|---|---|
> | 1480 B | 0 | 1 |
> | 1480 B | 185 | 1 |
> | 1020 B | 370 | 0 |
>
> The second fragment starts at byte $185 \times 8 = 1480$ of the original payload and the third at byte $370 \times 8 = 2960$. The loss of any one fragment loses the whole datagram, because the destination cannot complete reassembly.

If DF is set, a router that would have to fragment instead discards the datagram and returns an ICMP Destination Unreachable ("fragmentation needed and DF set") message. Path MTU discovery ([RFC 1191](https://datatracker.ietf.org/doc/html/rfc1191)) sets DF on every datagram and lowers the source's size estimate on each such message, so the source avoids fragmentation.

## IP addressing

- IPv4 uses 32-bit addresses written in "dotted quad" notation, four 8-bit numbers separated by dots.
  - Ex: `192.168.1.1`
- IPv6 uses 128-bit addresses written as eight groups of four hexadecimal digits.
  - Ex: `2001:0db8:85a3:0000:0000:8a2e:0370:7334`

### IP prefixes

Addresses are allocated in blocks called prefixes. Addresses in an $L$-bit prefix share their first $L$ bits, which leaves $2^{32-L}$ addresses in the block. Prefixes are written in "addr/prefix" notation. For example, `128.13.0.0/16` is a 16-bit prefix containing $2^{32-16} = 65536$ addresses.

For `128.13.0.0/16`, the first 16 bits name the network and the rest name the host:

```plaintext
        Network                Host
+----------+----------+----------+----------+
| 10000000 | 00001101 |   ....   |   ....   |
+----------+----------+----------+----------+
```

Originally the leading bits of an address fixed the size of its block ([RFC 791](https://datatracker.ietf.org/doc/html/rfc791), section 2.3):

- Class A: leading bit `0`, `/8` network prefix, $2^{24}$ addresses
- Class B: leading bits `10`, `/16` network prefix, $2^{16}$ addresses
- Class C: leading bits `110`, `/24` network prefix, $2^{8}$ addresses

The address above begins with `10`, so it was a class B network. Allocation still works in blocks, but class boundaries are ignored in favor of CIDR, Classless Inter-Domain Routing ([RFC 4632](https://datatracker.ietf.org/doc/html/rfc4632)), which allows prefixes of any length. An organization that needs 2000 addresses can receive a `/21` ($2^{11} = 2048$ addresses) instead of a class B block of 65,536.

## IP datagram forwarding

A sending host first compares the network bits of its own address and the destination's. A host at `128.13.42.7/24` sending to `128.13.42.200` finds the same first 24 bits and delivers directly over the link layer, using [[systems/networks/3-network/ARP|ARP]] to resolve the destination's MAC address. For `128.13.7.9` the network bits differ, so the host sends the datagram to its default gateway, a router, resolving the gateway's MAC address instead; the destination IP address in the header is unchanged.

The router then forwards the datagram to its next hop based on the destination IP address and the router's forwarding table. In pseudocode:

```text
if NetworkNum of destination == NetworkNum of one of my interfaces:
    deliver packet to destination over that interface (using ARP)
else if NetworkNum of destination is in my forwarding table:
    deliver packet to the NextHop router for that entry
else:
    deliver packet to default router
```

### Longest prefix match

With CIDR, several forwarding table entries can match the same destination. A `/16` and a more specific `/24` inside it can both contain the address. The router selects the longest matching prefix, which is the most specific one. The default route `0.0.0.0/0` matches every address, so it is chosen only when nothing longer matches:

```text
best = default route
for each entry in the forwarding table:
    if (destination & entry.Mask) == entry.NetworkNum:
        if entry.Mask is longer than best.Mask:
            best = entry
deliver packet to best.NextHop
```

> [!example] Longest prefix match
> Suppose the table holds `128.13.0.0/16 -> A` and `128.13.42.0/24 -> B`. A packet for `128.13.42.7` matches both entries, and the `/24` is selected because it is more specific, so the packet goes to B. A packet for `128.13.7.9` matches only the `/16` and goes to A.

## Related notes

- [[systems/networks/3-network/routing|routing]]
- [[systems/networks/3-network/ARP|ARP]]
- [[systems/networks/3-network/ICMP|ICMP]]
- [[systems/networks/3-network/networking-services|networking services]]
