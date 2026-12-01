---
title: Dynamic Host Configuration Protocol (DHCP)
aliases:
  - networks/3-network/DHCP
category: Networks
tags:
  - networks
  - dhcp
  - udp
  - ip-addressing
  - arp
date: 2024-02-23
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: The assignment of IP addresses and basic network configuration by DHCP, covering the discover, offer, request, and ack exchange, lease renewal and rebinding, and relays for subnets without a local server.
sources:
  - title: "RFC 2131: Dynamic Host Configuration Protocol"
    url: https://datatracker.ietf.org/doc/html/rfc2131
    type: rfc
  - title: "RFC 2132: DHCP Options and BOOTP Vendor Extensions"
    url: https://datatracker.ietf.org/doc/html/rfc2132
    type: rfc
  - title: "systemd sd-dhcp client and server implementation"
    url: https://github.com/systemd/systemd/tree/main/src/libsystemd-network
    type: code
  - title: "Computer Networks: A Systems Approach"
    url: https://book.systemsapproach.org/
    type: textbook
---

The Dynamic Host Configuration Protocol (DHCP, [RFC 2131](https://datatracker.ietf.org/doc/html/rfc2131)) assigns IP addresses to devices that join a network, so that a host obtains an address without manual configuration. A server leases addresses from a pool, clients request and renew leases, and relays forward requests to servers on other subnets.

Besides the address, a DHCP server hands out the rest of the configuration a host needs to use it, as options defined in [RFC 2132](https://datatracker.ietf.org/doc/html/rfc2132): the subnet mask (option 1), the default router (option 3), DNS servers (option 6), and the lease time (option 51).

## Core idea

A MAC address identifies a network interface and is normally fixed by the manufacturer, although many operating systems now randomize it per network. An IP address is assigned, and the assignment can move to a different device over time. This allows networks to renumber and reuse addresses, and DHCP manages the assignments. The server records each lease against the client identifier (option 61) if the client sends one, and otherwise against the hardware address in the `chaddr` field.

DHCP runs on top of [[systems/networks/4-transport/UDP|UDP]], with the server on port 67 and the client on port 68. It must operate before the client has an address, so the client sends its first messages from source address 0.0.0.0 to the limited broadcast address 255.255.255.255.

## DHCP server

The DHCP server assigns IP addresses on the network. It is typically a router or a server, and it manages a pool of addresses. A device joining the network performs the following exchange:

1. The device broadcasts a **DHCP Discover**, since it does not yet have the server's address or its own.
2. Each server that hears it may answer with a **DHCP Offer** containing an IP address available for assignment, in the `yiaddr` ("your IP address") field.
3. The device picks one offer and broadcasts a **DHCP Request** for that address, carrying the chosen server's address in the server identifier option (54).
4. The chosen server confirms with a **DHCP Ack**, which carries the lease time and the other options.

The Request is broadcast, even though the client knows the chosen server's address, so that every server that made an offer sees it. A server whose identifier does not appear in the Request takes it as a refusal of its offer and can assign the offered address to another client. If the chosen server can no longer grant the address, it answers with a **DHCP Nak** and the client starts over.

The sequence below shows the exchange on a home network whose router, 192.168.1.1, runs the DHCP server.

```mermaid
sequenceDiagram
    participant C as Client (no IP yet)
    participant S as DHCP server 192.168.1.1

    Note over C,S: Client broadcasts from 0.0.0.0:68 to 255.255.255.255:67
    C->>S: DHCP Discover (broadcast)
    S-->>C: DHCP Offer, yiaddr 192.168.1.57, lease 86400 s
    C->>S: DHCP Request (broadcast), requested IP 192.168.1.57, server ID 192.168.1.1
    S-->>C: DHCP Ack, 192.168.1.57 mask 255.255.255.0, router and DNS 192.168.1.1
    Note over C: Client probes 192.168.1.57 with ARP, then configures it
```

Before using the address, the client should check that no other host already holds it, for example with an [[systems/networks/3-network/ARP|ARP]] request for the address (RFC 2131, section 2.2). If some host answers, the client sends a **DHCP Decline** to the server and restarts the exchange.

A network can run more than one DHCP server for fault tolerance. If one server fails, a client can get an address from another, since the Discover reaches every server on the subnet.

## DHCP client

DHCP clients are built into most devices that connect to a network. Assignments are leases of fixed duration, and the client keeps two timers measured from the start of the lease (RFC 2131, section 4.4.5):

- At **T1**, by default half the lease, the client enters the renewing state and sends a **DHCP Request** by unicast to the server that granted the lease. The server extends the lease with a **DHCP Ack**.
- At **T2**, by default 7/8 of the lease, if no Ack has arrived, the client enters the rebinding state and broadcasts the Request, so that any server able to extend the lease can answer.
- If the lease expires with no Ack, the client must stop using the address and return to the Discover step.

With the 86400 s (24 hour) lease above, the client renews at hour 12 and, if its server is down, broadcasts at hour 21. A server can override both defaults with the renewal (58) and rebinding (59) time options. A client that leaves the network can end its lease early with a **DHCP Release**.

## DHCP relay

Broadcasts do not cross routers, so a Discover reaches only servers on the client's own subnet. Rather than running a DHCP server on every subnet, a network can place a **DHCP relay agent** on each one, usually on the subnet's router. The relay listens for client broadcasts (Discover and Request), writes its own address on the client's subnet into the `giaddr` ("gateway IP address") field, and forwards the message by unicast to a server elsewhere.

The `giaddr` value serves the server in two ways. It selects the pool: a relay at 10.0.5.1 tells the server to offer an address from the subnet containing 10.0.5.1. It also gives the return path: the server sends its Offer and Ack to port 67 at `giaddr`, and the relay delivers them to the client on the local subnet.

## Related notes

- [[systems/networks/3-network/ARP|ARP]]
- [[systems/networks/3-network/internetworking|internetworking]]
- [[systems/networks/4-transport/UDP|UDP]]
- [[systems/networks/5-application/DNS|DNS]]
