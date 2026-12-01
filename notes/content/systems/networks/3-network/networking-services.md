---
title: "Networking Services: Store-and-Forward Packet Switching and Datagrams vs. Virtual Circuits"
aliases:
  - networks/3-network/networking-services
category: Networks
tags:
  - networks
  - packet-switching
  - datagrams
  - virtual-circuits
  - forwarding
date: 2024-02-16
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: The two service models a packet-switched network can offer, connectionless datagrams and connection-oriented virtual circuits, and the tradeoffs between them.
sources:
  - title: "Computer Networks: A Systems Approach"
    url: https://book.systemsapproach.org/
    type: textbook
---

A packet-switched network offers the layers above it one of two service models. In the connectionless datagram model each packet carries its full destination address and is forwarded independently. In the connection-oriented virtual circuit model the network sets up a path before data flows, and packets carry a short connection identifier.

Both models run on store-and-forward packet switching. The choice between them determines how much state a router holds, what a packet header must carry, and what happens when a link fails. The role of the network layer itself is discussed in [[systems/networks/3-network/motivation|motivation behind the network layer]].

## Store-and-forward packet switching

A router receives a complete packet, stores it temporarily if necessary, and then forwards it toward the next hop. Links are shared over time by statistical multiplexing, in which packets from many flows take turns on a link as they arrive instead of each flow holding a fixed share of its capacity. When several inputs send to the same output at once, the excess packets wait in a buffer, typically a FIFO queue, and when the buffer is full, arriving packets are dropped. Receiving the whole packet before sending it on adds one transmission delay per hop; [[systems/networks/0-foundation/3-performance#Components of delay|components of delay]] works through the arithmetic.

## Datagrams

Datagrams are a connectionless service. Each packet is independent, carries the full destination address, and can take a different route to the destination, like postal letters. A router forwards a datagram by looking up its destination address in a forwarding table that maps destinations to next hops. In IP the entries are address prefixes, matched by longest prefix ([[systems/networks/3-network/internetworking|internetworking]]), and routing protocols update them as the topology changes.

With no setup, a host can send to any destination at any time, but the service makes no guarantees. Consecutive packets to the same destination may follow different paths and arrive out of order, and a packet dropped at a full buffer is lost. IP is the datagram service of the internet, and [RFC 791](https://www.rfc-editor.org/rfc/rfc791) states that it "does not provide a reliable communication facility", with no acknowledgments and no retransmissions. Where an application needs ordering or reliability, a transport protocol such as TCP provides it end to end ([[systems/networks/4-transport/transport-overview|transport layer overview]]).

## Virtual circuits

Virtual circuits are a connection-oriented service. The network sets up a path between source and destination before any data flows, like a phone call, and every packet of the connection follows that path. A circuit is either configured by an administrator and left in place (a permanent virtual circuit, PVC) or set up and torn down on demand by a signalling protocol (a switched virtual circuit, SVC). Signalled setup adds at least one round-trip time before the first data packet can be sent.

Each packet carries a short virtual circuit identifier (VCI) instead of a full address. A VCI has meaning only on a single link, so each switch rewrites it as the packet passes through. A switch holds one table entry per circuit, mapping (incoming interface, incoming VCI) to (outgoing interface, outgoing VCI). Because the identifier is link-local, a switch can choose any value not already in use on that link when the circuit is set up, without coordinating circuit numbers across the network, and the field stays small. Forwarding is an exact-match lookup on the interface and VCI.

For example, take a circuit from host A to host B through three switches, with these entries installed at setup:

```plaintext
     VCI 3        VCI 12        VCI 5        VCI 7
  A -------> S1 --------> S2 --------> S3 -------> B
           0    2       1    3       0    1      (interfaces)

  switch   in (interface, VCI)   out (interface, VCI)
  S1       (0, 3)                (2, 12)
  S2       (1, 12)               (3, 5)
  S3       (0, 5)                (1, 7)
```

A sends each packet with VCI 3. S1 matches (0, 3), rewrites the VCI to 12 and sends the packet out interface 2. S2 and S3 do the same, so B receives the packet with VCI 7. Another circuit may use VCI 3 or 12 on any other link without conflict.

X.25, Frame Relay and ATM are virtual circuit networks. The internet does not use virtual circuits end to end, but MPLS ([RFC 3031](https://www.rfc-editor.org/rfc/rfc3031)) applies the same label swapping inside provider networks. An ingress router assigns each IP packet a short, locally significant label, and each later router replaces the label using a table lookup without examining the IP header. [[systems/networks/3-network/internetworking#Connecting datagram and virtual circuit networks|Internetworking]] shows IP datagrams carried across such a network.

## Tradeoffs

| Issue | Datagram | Virtual circuit |
|-------|----------|-----------------|
| Setup phase | Not needed | Required, at least one RTT |
| Router state | Per destination prefix | Per connection |
| Addresses | Packet carries full destination address | Short link-local VCI |
| Path choice | Independently for each packet | Once, at setup |
| Link failure | Routing finds another path | Circuits through the link break |
| QoS | Hard to provide | Easier to provide |

When a link fails under a datagram service, packets in flight on it are lost and routing moves later packets to another path. Under a virtual circuit service, every circuit through the failed link is broken and must be set up again. Per-connection state is also what makes QoS easier for circuits, since the network can reserve buffer space and bandwidth for each connection at setup and refuse one it cannot serve. That state also has a cost. A virtual circuit switch's table grows with the number of connections through it, while a datagram router's table grows with the number of destination prefixes, independent of how many flows are active.

## Related notes

- [[systems/networks/3-network/motivation|motivation behind the network layer]]
- [[systems/networks/3-network/internetworking|internetworking]]
- [[systems/networks/0-foundation/3-performance|network performance]]
- [[systems/networks/4-transport/transport-overview|Transport Layer Overview]]
- [[systems/networks/2-direct-links/switching|Switched Ethernet]]
