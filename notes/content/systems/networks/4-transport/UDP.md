---
title: UDP
aliases:
  - networks/4-transport/UDP
category: Networks
tags:
  - udp
  - transport-layer
  - datagrams
  - demultiplexing
  - checksum
date: 2024-02-25
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: draft
description: What UDP adds to IP and what it leaves out, its 8-byte header and checksum, and the applications for which it is a better fit than TCP.
sources:
  - title: "RFC 768: User Datagram Protocol"
    url: https://datatracker.ietf.org/doc/html/rfc768
    type: spec
  - title: "RFC 8200: IPv6 Specification"
    url: https://datatracker.ietf.org/doc/html/rfc8200#section-8.1
    type: spec
  - title: "RFC 8085: UDP Usage Guidelines"
    url: https://datatracker.ietf.org/doc/html/rfc8085
    type: spec
  - title: "Computer Networks: A Systems Approach"
    url: https://book.systemsapproach.org/
    type: textbook
---

A UDP header is 8 bytes long and holds four 16-bit fields: two ports, a length and a checksum. With the ports and the checksum, the User Datagram Protocol (UDP, [RFC 768](https://datatracker.ietf.org/doc/html/rfc768)) adds process-to-process demultiplexing and an integrity check to the service of the network layer, and nothing else. It delivers discrete messages, called datagrams, between application processes without setting up a connection.

UDP provides no connection setup, no ordering, no retransmission, no flow control, and no congestion control. A datagram may arrive once, arrive more than once, arrive out of order, or not arrive, and the application must handle each case.

Each send becomes one datagram and each receive returns at most one, so message boundaries are preserved.

A receiving socket is selected by destination address and port alone. One socket therefore receives from every sender, and `recvfrom` reports each sender's address.

## The header

| Field | Meaning |
| --- | --- |
| Source port | Sending process, so the peer can reply; zero if unused |
| Destination port | Receiving process |
| Length | Header plus data, in bytes |
| Checksum | Integrity check over a pseudo-header, the header, and the data |

The Length field caps a datagram at 65,535 bytes. The largest payload is therefore 65,507 bytes over IPv4 (after 20 bytes of IP header and 8 of UDP header) and 65,527 over IPv6 ([RFC 8085](https://datatracker.ietf.org/doc/html/rfc8085#section-1)). IP fragments a datagram larger than the path MTU, and losing any fragment loses the datagram, so RFC 8085 recommends smaller datagrams.

## The checksum

The checksum is the [[systems/networks/2-direct-links/errors#The Internet checksum|Internet checksum]] over a pseudo-header, the UDP header, and the data. The pseudo-header is not transmitted. It holds the source and destination IP addresses, the protocol number (17), and the UDP length, so a misdelivered datagram fails the check.

A transmitted zero means no checksum was computed, and a computed zero is sent as `0xFFFF`. The checksum is optional over IPv4. Over IPv6 it is mandatory by default, and receivers discard datagrams with a zero checksum ([RFC 8200, Section 8.1](https://datatracker.ietf.org/doc/html/rfc8200#section-8.1)).

A 29-byte DNS query from port 52113 on 192.0.2.10 to port 53 on 198.51.100.53 has Length 37.

```text
pseudo-header  c0 00 02 0a  c6 33 64 35  00 11 00 25   src IP, dst IP, 0, 17, length 37
UDP header     cb 91 00 35  00 25 5d d1                 52113, 53, 37, checksum 0x5dd1
```

The sender sums these words and the payload in ones' complement, with the checksum field at zero, and complements the result. The receiver repeats the sum with the checksum included and accepts the datagram if it equals `0xFFFF`.

> [!note]- Checking the example against the Linux receive path
> The datagram was built in Python with an RFC 1071 checksum. As an independent check, the same payload, re-addressed to 127.0.0.1 with its checksum recomputed, was injected through a raw socket on a shared 4-vCPU cloud VM (Linux 6.18, Python 3.13). The kernel delivered it to a bound UDP socket; with one checksum bit flipped it was dropped and `InCsumErrors` in `/proc/net/snmp` rose by one. On the same machine `sendto` accepted a 65,507-byte payload and refused 65,508 bytes with `EMSGSIZE`.

## When to use it

TCP's guarantees come at the cost of connection setup latency, retransmission delays, and stalls for in-order delivery. Applications for which a late message is of no more use than a lost one run on UDP. Real-time audio and video and online games are in this category, since a retransmitted frame arrives too late to be used.

DNS uses UDP because a query and its answer usually each fit in one datagram, and a TCP handshake would add a round trip per lookup. A response too large for UDP is retried over TCP (see [[systems/networks/5-application/DNS#Protocol|DNS]]).

An application that requires reliability over UDP must implement it itself, as [[systems/networks/5-application/quic-http2-http3|QUIC]] does. RFC 8085 directs it to implement congestion control as well.

## Related notes

- [[systems/networks/4-transport/TCP|TCP]]
- [[systems/networks/4-transport/transport-overview|transport layer overview]]
- [[systems/networks/sockets|sockets]]
- [[systems/networks/5-application/DNS|DNS]]
