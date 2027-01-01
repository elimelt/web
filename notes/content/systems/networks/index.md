---
title: Networks
category: Networks
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: "Notes on computer networks by layer, from signals on a cable to HTTP and the Linux network stack, with a reading order for beginners and a table that maps common network problems to their causes."
---

These notes cover computer networks from the physical layer to applications, and the network stack of the Linux kernel. The six notes for beginners assume that you can program, but no knowledge of networks.

<span id="if-networks-are-new-to-you"></span>

## Reading order for beginners

The other notes use the terms and mechanisms that these six introduce.

1. [Network components and protocols](/systems/networks/0-foundation/1-network-components-and-protocols): layers, headers, and how each header identifies the protocol inside it.
2. [The physical layer](/systems/networks/0-foundation/2-physical-layer): transmission, propagation and queueing delay, and store-and-forward switching.
3. [Performance](/systems/networks/0-foundation/3-performance): bandwidth, round-trip time and the bandwidth-delay product, and which of them limits a transfer.
4. [Internetworking](/systems/networks/3-network/internetworking): IP addresses, prefixes, longest-prefix matching and fragmentation.
5. [Transport layer overview](/systems/networks/4-transport/transport-overview): ports, sockets, and what TCP and UDP add to IP.
6. [TCP](/systems/networks/4-transport/TCP): connection setup, acknowledgements and retransmission in a recorded connection, and congestion control.

<span id="how-do-bits-get-across-one-link"></span>

## Physical and link layers

- [Media](/systems/networks/1-physical/media): how signals weaken over distance in copper, fibre and radio.
- [Coding and modulation](/systems/networks/1-physical/coding-and-modulation): line codes that keep the receiver's clock synchronized, and how radio symbols carry bits.
- [Information theory](/systems/networks/0-foundation/information-theory): entropy, compression limits and the capacity of a noisy channel.
- [Framing](/systems/networks/2-direct-links/framing): how a receiver finds the boundaries between messages.
- [Error detection and correction](/systems/networks/2-direct-links/errors): the Internet checksum, CRCs and Hamming codes, and which errors each one misses.
- [Automatic repeat request](/systems/networks/2-direct-links/retransmission): stop-and-wait, Go-Back-N and Selective Repeat, and how many sequence numbers a window needs.
- [Multiple access](/systems/networks/2-direct-links/multiple-access): ALOHA, listening before sending (CSMA) and exponential backoff on a shared channel.
- [Switched Ethernet](/systems/networks/2-direct-links/switching): MAC learning, broadcast storms and the spanning tree protocol.
- [Wireless](/systems/networks/2-direct-links/wireless): hidden terminals, requests and permissions to send (RTS/CTS), and link-layer acknowledgements.

<span id="who-decides-where-a-packet-goes"></span>

## Network layer

- [Motivation behind the network layer](/systems/networks/3-network/motivation): why a single Ethernet does not scale to the Internet.
- [Networking services](/systems/networks/3-network/networking-services): datagrams, virtual circuits and address translation (NAT), compared by the state that routers keep.
- [ARP](/systems/networks/3-network/ARP): how a host finds the Ethernet address for an IP address, and why a forged reply is accepted.
- [DHCP](/systems/networks/3-network/DHCP): address leases, and what happens when the server is unavailable.
- [ICMP](/systems/networks/3-network/ICMP): `ping`, `traceroute`, and finding the largest packet that a path carries (path MTU discovery).
- [Routing](/systems/networks/3-network/routing): distance-vector and link-state protocols, the count-to-infinity problem, and Dijkstra's algorithm.
- [The global Internet](/systems/networks/3-network/global-internet): autonomous systems, the independently run networks that make up the Internet, shown on a real route from London to Seattle.
- [BGP](/systems/networks/3-network/BGP): which routes a network announces to its customers, peers and providers, and how withdrawals propagate.

## Transport and application layers

- [UDP](/systems/networks/4-transport/UDP): the datagram format, checksum and source address, and request-response over UDP.
- [Flow control](/systems/networks/4-transport/flow-control): the TCP receive window, zero-window probes and buffer sizes on Linux.
- [ACK clocking](/systems/networks/4-transport/ACK-clocking): how acknowledgements pace a sender, and why an oversized window only adds queueing delay.
- [Application layer overview](/systems/networks/5-application/overview): how loss affects a call over TCP and over UDP, and how to choose a transport.
- [DNS](/systems/networks/5-application/DNS): delegation, recursive resolution, and caching for a record's time to live (TTL).
- [HTTP](/systems/networks/5-application/HTTP): methods, idempotence, conditional requests, caching and connection reuse.
- [QUIC, HTTP/2 and HTTP/3](/systems/networks/5-application/quic-http2-http3): multiplexed streams and head-of-line blocking.
- [CDNs](/systems/networks/5-application/CDNs): edge caches, request routing and cache invalidation.

<span id="inside-the-linux-kernel"></span>

## Linux and sockets

- [Socket reference](/systems/networks/sockets): every sockets call in C and Python, what it waits for, and its errors.
- [A packet through the Linux network stack](/systems/networks/linux-stack): seven notes on interrupts, segment merging, `epoll` wakeups, multicore receive, transmit queues and kernel bypass. They assume the protocols above.

<span id="its-slow"></span>

<span id="something-never-arrived"></span>

<span id="machines-cant-find-each-other"></span>

## Common problems

| Problem | Likely cause, or what to check | Note |
| --- | --- | --- |
| A faster link does not shorten downloads | Round trips take most of the time | [Performance](/systems/networks/0-foundation/3-performance#reducing-round-trips) |
| A transfer uses only part of the link, without loss | The receive window is too small; setting a larger buffer by hand can make this worse | [Flow control](/systems/networks/4-transport/flow-control#one-window-per-round-trip) |
| Other traffic slows down during a large transfer | A queue builds up at the bottleneck link or in the sending machine | [ACK clocking](/systems/networks/4-transport/ACK-clocking), [Transmit queues](/systems/networks/linux-stack/transmit-path) |
| A page with many small files loads slowly | Each request waits for a round trip or a new connection | [HTTP](/systems/networks/5-application/HTTP#connection-reuse-and-page-load-time) |
| Pages load slowly from a distant server | Round trips are long; an edge server shortens connection setup, and more if it holds a copy | [CDNs](/systems/networks/5-application/CDNs#latency-with-and-without-a-cached-copy) |
| A call over TCP breaks up, although no data is lost | Retransmission delays the audio past its playback time | [Application layer overview](/systems/networks/5-application/overview) |
| One lost packet stalls every download on a page | HTTP/2 streams share one TCP connection | [QUIC, HTTP/2 and HTTP/3](/systems/networks/5-application/quic-http2-http3) |
| One server core is fully loaded and the others are idle | All packets belong to one flow, or to flows that hash to the same core | [Multicore receive](/systems/networks/linux-stack/receive-side-scaling) |
| `send` returned, but the server did not get the data | `send` returns once the data is in the local socket buffer | [Socket reference](/systems/networks/sockets#what-each-call-waits-for) |
| The data has arrived, but the server is still blocked | In edge-triggered mode `epoll` reports new arrivals, and data left unread causes no further event | [`epoll` wakeups](/systems/networks/linux-stack/tcp-receive-and-wakeups) |
| A request got no reply, and may have to be sent again | A retry is safe if the request is idempotent or carries an idempotency key, by which the server recognizes a repeat | [HTTP](/systems/networks/5-application/HTTP#idempotent-methods-and-retries) |
| A UDP request got no reply | UDP does not retransmit; the client has to, and has to match replies to requests | [UDP](/systems/networks/4-transport/UDP#retries-and-request-numbers) |
| Two wireless stations lose frames that they send at the same time | Neither can hear the other (hidden terminals) | [Wireless](/systems/networks/2-direct-links/wireless) |
| Small requests work and large ones hang | A link has a smaller maximum packet size (MTU), and the ICMP message that reports it is blocked | [ICMP](/systems/networks/3-network/ICMP#path-mtu-discovery) |
| Some clients still reach a server's old address | Resolvers cache the old DNS record until its TTL expires | [DNS](/systems/networks/5-application/DNS#time-to-live-and-changing-an-address) |
| Hosts lose their addresses one after another | The DHCP server is down and leases expire | [DHCP](/systems/networks/3-network/DHCP) |
| Packets for the router go to another host | A wrong or forged ARP entry | [ARP](/systems/networks/3-network/ARP#arp-spoofing) |
| A LAN is flooded after a cable was added | A loop between switches without a spanning tree | [Switched Ethernet](/systems/networks/2-direct-links/switching) |

<span id="where-the-ideas-come-from"></span>

## Papers and textbook

- [Networking papers](/systems/research/networking): the [end-to-end argument](/systems/research/networking/end-to-end-arguments-in-sys-design), the [design philosophy of the Internet protocols](/systems/research/networking/internet-design-philosophy) and the [development of the DNS](/systems/research/networking/development-of-the-dns).
- [Computer Networks: A Systems Approach](/systems/networks/reference): which section of the free textbook corresponds to which note.
