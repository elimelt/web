---
title: Design Philosophy of DARPA Internet Protocols
aliases:
  - systems-research/internet-design-philosophy
  - systems/research/internet-design-philosophy
category: Systems Research
tags:
  - internet
  - design
  - systems
  - networking
  - paper-notes
  - packet-switching
  - datagrams
date: 2025-01-14
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Review notes on Clark's 1988 paper ranking the goals behind the DARPA internet protocols, and the datagram, TCP/IP split, fate sharing and weaknesses that follow from them.
sources:
  - title: The Design Philosophy of the DARPA Internet Protocols (SIGCOMM 1988)
    url: http://ccr.sigcomm.org/archive/1995/jan95/ccr-9501-clark.pdf
    type: paper
---

[The Design Philosophy of the DARPA Internet Protocols](http://ccr.sigcomm.org/archive/1995/jan95/ccr-9501-clark.pdf) (David D. Clark, SIGCOMM 1988) is a retrospective that states, in priority order, the goals against which the internet protocols were designed, and relates the principal design decisions to them: packet switching, the datagram, the separation of TCP from IP, and fate sharing.

## Citation

- D. D. Clark, [The Design Philosophy of the DARPA Internet Protocols](http://ccr.sigcomm.org/archive/1995/jan95/ccr-9501-clark.pdf), *Proc. SIGCOMM ’88*, Computer Communication Review 18(4):106–114, August 1988.

## Problem

The structure of TCP/IP appears arbitrary without knowledge of the goals it was designed to meet, and the ordering of those goals matters as much as the list. The network was built for military use, so survivability ranked first and accountability last; a network built for commercial operation would have made different tradeoffs from the same catalog.

## Main idea

The fundamental goal was "an effective technique for multiplexed utilization of existing interconnected networks."

Multiplexing means many communicating parties share a channel. Circuit switching reserves a fixed share of every link on the path for the duration of a call, which gives predictable performance but holds the capacity while the parties are idle. Packet switching lets packets from many parties share each link as they arrive. Utilization improves, but packets can be lost, delayed or reordered. Clark chose it because the networks being joined, including the ARPANET, were already packet switched, and the target applications, such as remote login, fit the packet model. It also exploits redundant paths: a transport-layer connection survives as long as some path between the hosts exists.

Interconnection means joining heterogeneous networks, each with its own protocols and addressing, into one internet, using gateways (now called routers) that forward packets between them.

The secondary goals, in the paper's order of importance:

1. Continue despite loss of networks or gateways
2. Support multiple types of communication service
3. Accommodate a variety of networks
4. Permit distributed management of resources, since gateways are run by separate organizations
5. Be cost effective
6. Permit host attachment with a low level of effort
7. Make resource use accountable, meaning usage can be measured and attributed

## Datagrams

The [[systems/networks/3-network/networking-services|datagram]] is the key building block. It is connectionless: no state is set up ahead of time, and each packet is forwarded independently. Clark ties it to three goals. Gateways hold no per-connection state, so a gateway failure loses nothing a connection needs. A datagram is the least a network can be asked to provide, so almost any network can carry IP. And other services can be built on top of it.

The last point is why TCP and IP are separate. They began as one protocol providing a reliable byte stream, but real-time packet voice, where a late packet is worse than a lost one, and the XNET debugger, which had to work while the network was failing, needed something else. The protocol was split so that [[systems/networks/4-transport/TCP|TCP]] provides the reliable stream and IP the datagram, and [[systems/networks/4-transport/UDP|UDP]] was added as the application-level interface to the bare datagram service. TCP runs directly on IP, beside UDP.

## Supporting a variety of networks

IP assumes only that a network can carry a packet of reasonable size, with reasonable but not perfect reliability, and can address hosts. Reliability and ordering are left to the endpoints. Later accounts call IP the thin waist of an hourglass: many link technologies below it, many transports and applications above, one common interface between them. Lower layers can change without any effect visible to applications.

The same hiding has costs. Endpoints cannot see link conditions such as a filling queue unless IP itself carries the signal, as Explicit Congestion Notification ([RFC 3168](https://www.rfc-editor.org/rfc/rfc3168)) later added. And since every host and router depends on the IP interface, changing it is slow.

## Fate sharing

Clark defines fate sharing as the principle that "it is acceptable to lose the state information associated with an entity if, at the same time, the entity itself is lost." Connection state such as sequence numbers therefore lives in the hosts. Unlike replicating state inside the network, this tolerates any number of intermediate failures and is easier to engineer. The cost is more trust in the host, whose faulty sequencing code breaks only its own connections. This is the [[systems/research/networking/end-to-end-arguments-in-sys-design|end-to-end argument]] applied to network resilience.

> [!tip] Fate sharing
> Connection state is kept at the endpoint that depends on it, so a failure can destroy only state belonging to the party that failed.

## Strengths and weaknesses

The strongest evidence for the design is its operation at internet scale. Clark lists the weaknesses himself, each tied to a goal low in the ranking. The architecture has few tools for accounting or for distributed management of routing. Attaching a host costs more than in architectures where the network does more. Header overhead is high for small packets: a TCP/IP header is 40 bytes, so a remote-login keystroke with 1 byte of data travels in a 41-byte packet that is under 3% payload. And the architecture gives no way to specify throughput or delay.

The paper ends by proposing the flow, a sequence of packets between endpoints, as a better building block for resource management. Gateways would keep per-flow soft state that hosts refresh periodically, so a gateway crash loses nothing the next refresh does not restore.

## Further reading

- [Principles of Computer System Design](https://ocw.mit.edu/courses/res-6-004-principles-of-computer-system-design-an-introduction-spring-2009/pages/online-textbook/)

## Sources

- [The Design Philosophy of the DARPA Internet Protocols](http://ccr.sigcomm.org/archive/1995/jan95/ccr-9501-clark.pdf)

## Related notes

- [[systems/research/networking/end-to-end-arguments-in-sys-design|End-to-End Arguments in System Design]]
- [[systems/research/networking/development-of-the-dns|Development of the Domain Name System]]
- [[systems/networks/3-network/networking-services|Networking Services]]
- [[systems/networks/0-foundation/1-network-components-and-protocols|Network Components and Protocols]]
- [[systems/networks/2-direct-links/multiple-access|Multiple Access]]
- [[systems/networks/5-application/overview|Application Layer Overview]]
- [[systems/networks/3-network/motivation|Motivation behind the Network Layer]]
