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
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: "Notes on Clark's 1988 paper, which ranks the goals behind the DARPA internet protocols and traces the datagram, the TCP/IP split, fate sharing and the known weaknesses back to that ranking."
sources:
  - title: The Design Philosophy of the DARPA Internet Protocols (SIGCOMM 1988)
    url: http://ccr.sigcomm.org/archive/1995/jan95/ccr-9501-clark.pdf
    type: paper
---

Among the goals of the DARPA internet protocols, survivability ranked first and accountability last, because the network was built for military use. A network built for commercial operation would have made different tradeoffs from the same catalog of goals.

David D. Clark gives that ranking in [The Design Philosophy of the DARPA Internet Protocols](http://ccr.sigcomm.org/archive/1995/jan95/ccr-9501-clark.pdf) (SIGCOMM 1988), a retrospective that relates packet switching, the datagram, the separation of TCP from IP, and fate sharing to it. In his account the structure of TCP/IP appears arbitrary without the goals, and their order matters as much as the list.

## The fundamental goal

The fundamental goal was "an effective technique for multiplexed utilization of existing interconnected networks."

Multiplexing means many communicating parties share a channel. Circuit switching reserves a fixed share of every link on the path for the duration of a call. Performance is predictable, but the capacity stays reserved while the parties are idle. Packet switching lets packets from many parties share each link as they arrive. Utilization improves, but packets can be lost, delayed or reordered.

Clark chose packet switching because the networks being joined, including the ARPANET, were already packet switched, and the target applications, such as remote login, fit the packet model. Packet switching also exploits redundant paths, since a transport-layer connection survives as long as some path between the hosts exists.

Interconnection means joining heterogeneous networks, each with its own protocols and addressing, into one internet. Gateways (now called routers) forward packets between them.

The secondary goals, in the paper's order of importance:

1. Continue despite loss of networks or gateways
2. Support multiple types of communication service
3. Accommodate a variety of networks
4. Permit distributed management of resources, since gateways are run by separate organizations
5. Be cost effective
6. Permit host attachment with a low level of effort
7. Make resource use accountable, meaning usage can be measured and attributed

## Datagrams

The [[systems/networks/3-network/networking-services|datagram]], the key building block, is connectionless. No state is set up ahead of time, and each packet is forwarded independently.

Clark ties it to several goals. Gateways hold no per-connection state, so a gateway failure loses nothing a connection needs. A datagram is the least a network can be asked to provide, so almost any network can carry IP. Other services can be built on top of it.

TCP and IP began as one protocol providing a reliable byte stream, and that last property is what allowed them to be separated. Real-time packet voice, where a late packet is worse than a lost one, needed something else. So did the XNET debugger, which had to work while the network was failing. The protocol was split so that [[systems/networks/4-transport/TCP|TCP]] provides the reliable stream and IP the datagram. [[systems/networks/4-transport/UDP|UDP]] was added as the application-level interface to the bare datagram service, and TCP runs directly on IP beside it.

## Supporting a variety of networks

IP assumes only that a network can carry a packet of reasonable size, with reasonable but not perfect reliability, and can address hosts. Reliability and ordering are left to the endpoints.

Later accounts call IP the thin waist of an hourglass. Many link technologies sit below it and many transports and applications above, with one common interface between them. Lower layers can change without any effect visible to applications.

The same hiding means that endpoints cannot see link conditions such as a filling queue unless IP itself carries the signal, as Explicit Congestion Notification ([RFC 3168](https://www.rfc-editor.org/rfc/rfc3168)) later added. Every host and router also depends on the IP interface, so changing it is slow.

## Fate sharing

Clark defines fate sharing as the principle that "it is acceptable to lose the state information associated with an entity if, at the same time, the entity itself is lost." Connection state such as sequence numbers therefore lives in the hosts that depend on it, and a failure can destroy only state belonging to the party that failed. The principle is the [[systems/research/networking/end-to-end-arguments-in-sys-design|end-to-end argument]] applied to network resilience.

Compared with replicating that state inside the network, fate sharing tolerates any number of intermediate failures and is easier to engineer. Its cost is more trust in the host, whose faulty sequencing code breaks only its own connections.

## Weaknesses Clark lists

The strongest evidence for the design is its operation at internet scale. Clark lists the weaknesses himself, each tied to a goal low in the ranking.

- The architecture has few tools for accounting or for distributed management of routing.
- Attaching a host costs more than in architectures where the network does more.
- Header overhead is high for small packets. A TCP/IP header is 40 bytes, so a remote-login keystroke with 1 byte of data travels in a 41-byte packet that is under 3% payload.
- The architecture gives no way to specify throughput or delay.

The paper ends by proposing the flow, a sequence of packets between endpoints, as a better building block for resource management. Gateways would keep per-flow soft state that hosts refresh periodically. A gateway crash would then lose nothing the next refresh does not restore.

## Further reading

- [Principles of Computer System Design](https://ocw.mit.edu/courses/res-6-004-principles-of-computer-system-design-an-introduction-spring-2009/pages/online-textbook/)

## Sources

- D. D. Clark, [The Design Philosophy of the DARPA Internet Protocols](http://ccr.sigcomm.org/archive/1995/jan95/ccr-9501-clark.pdf), *Proc. SIGCOMM ’88*, Computer Communication Review 18(4):106–114, August 1988.

## Related notes

- [[systems/research/networking/end-to-end-arguments-in-sys-design|End-to-End Arguments in System Design]]
- [[systems/research/networking/development-of-the-dns|Development of the Domain Name System]]
- [[systems/networks/3-network/networking-services|Networking Services]]
- [[systems/networks/0-foundation/1-network-components-and-protocols|Network Components and Protocols]]
- [[systems/networks/2-direct-links/multiple-access|Multiple Access]]
- [[systems/networks/5-application/overview|Application Layer Overview]]
- [[systems/networks/3-network/motivation|Motivation behind the Network Layer]]
