---
title: Network Components and Protocols
aliases:
  - networks/0-foundation/1-network-components-and-protocols
category: Networks
tags:
  - network-components
  - protocols
  - layering
  - osi-model
  - encapsulation
  - demultiplexing
  - arp
  - http
  - 802.11
  - physical-layer
date: 2024-01-04
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: How applications, hosts, routers and links make up a network, how networks are named by scale, and how protocol layering, encapsulation and demultiplexing organize the OSI and Internet models.
sources:
  - title: UW CSE 461 Computer Networks
    url: https://courses.cs.washington.edu/courses/cse461/
    type: course
  - title: "Computer Networks: A Systems Approach (Peterson and Davie)"
    url: https://book.systemsapproach.org/
    type: textbook
  - title: "RFC 1122: Requirements for Internet Hosts, Communication Layers"
    url: https://www.rfc-editor.org/rfc/rfc1122.html
    type: rfc
---

A browser that fetches a page over WiFi hands its request to HTTP. HTTP passes it to TCP, TCP to IP and IP to 802.11, and the radio sends the result as bits. Links carry those bits between adjacent nodes, and routers relay the message from link to link until it reaches the destination host. There the same protocols unwrap it in the opposite order. Each of them fixes the format and rules for one part of the job, and each relies only on the one beneath it; that arrangement is called layering.

## Parts of a network

**Application** (app, user). The program that uses the network to communicate with other machines. Browsers and email clients are applications.

**Host** (end system, edge device, node). The computer the application runs on. Desktops, laptops, and phones are hosts.

**Router** (switch, node, hub, intermediate system). A device that relays messages between links and connects networks together. A home access point and a cable modem both do this job. Strictly, a router forwards on IP addresses, a switch on MAC addresses, and a hub repeats bits (see [OSI layers](#osi-layers) and [[systems/networks/2-direct-links/switching|switched Ethernet]]).

**Link** (channel). A connection between nodes, such as an Ethernet cable, a fiber strand, or a wireless channel.

### Types of links

- **Full-duplex**: both ends can send and receive at the same time. Switched Ethernet runs full-duplex; the original shared-cable Ethernet was half-duplex.
- **Half-duplex**: bidirectional, but only one end can send at a time. WiFi is half-duplex, since all stations share one radio channel.
- **Simplex**: data flows in one direction only, from a single sender. Broadcast radio works this way.

### Wireless links

Wireless messages are **broadcast**. Every node in range receives them, whether or not it is the intended destination. Graph diagrams of wireless networks conventionally show only the logical links, since a drawing of every possible link would obscure the diagram.

## Network names by scale

| Name | Reach | Examples |
|------|-------|----------|
| Personal Area Network (PAN) | one person's vicinity | Bluetooth, USB, FireWire |
| Local Area Network (LAN) | one building | Ethernet, WiFi |
| Metropolitan Area Network (MAN) | one city | cable TV, DSL |
| Wide Area Network (WAN) | a country or region | a large ISP, 3G/4G |
| Internet | global | the Internet |

A set of interconnected networks is an **internetwork**, or **internet**. The Internet with a capital I is the global internet.

### Switched networks

**Switched networks** forward messages node to node until they reach their destination. The two principal kinds are **circuit-switched** networks (telephony) and **packet-switched** networks (most computer networks).

A circuit-switched network reserves capacity along a path for the duration of a connection and sends a continuous stream over it. A packet-switched network sends data in discrete chunks called **packets**, and links are shared among all packets that cross them. It typically uses **store-and-forward** switching, where each node receives the whole packet into memory before forwarding it to the next node; [[systems/networks/0-foundation/3-performance|performance]] works out the delay this adds per hop.

Networks use an **address** to identify the destination of a packet. A packet can go to one node (**unicast**), to all nodes (**broadcast**), or to a chosen subset (**multicast**).

## Network boundaries

```txt
(Router) --- (Host) --- client
   |
(Link)
   |
(Router) --- (Host) --- server
```

The network comprises everything below the application. Some treatments exclude the hosts, while CSE 461, the course these definitions come from, includes them.

When its internals are irrelevant, the middle of the network can be drawn as a generic cloud:

```txt
   +-- (Host) --- client
   |
(Cloud)
   |
   +-- (Host) --- server
```

## Key interfaces

Well-defined interfaces separate applications from the network, and the network's components from each other. **Protocols** and **layering** provide that modularity.

- Each instance of a protocol communicates with its peer using the same protocol.
- Each instance of a protocol uses only the services of the layer below it.

The conventional diagram draws a protocol as a horizontal connection between peers and stacks the layers vertically, with protocol Y in the layer below protocol X:

```txt
   (comm using X)
X <---------------> X  <- (peers)
^                   ^
| <- (Y service) -> |
|                   |
Y <---------------> Y  <- (peers)
    (comm using Y)
```

Examples of protocols: TCP, UDP, HTTP, FTP, SMTP, POP3, IMAP, DNS, DHCP, ARP, ICMP, IP, Ethernet, WiFi, Bluetooth, USB, DSL.

A browser fetching a page over WiFi runs this stack:

```txt
 (browser)
    ||
+--------+
| HTTP   |
+--------+
| TCP    |
+--------+
| IP     |
+--------+
| 802.11 |
+--------+
    ||
    ++==>
```

### Encapsulation

Layering is implemented by encapsulation. Each lower protocol wraps the higher protocol's data in its own format and adds information of its own, as a letter goes into an envelope before it is mailed.

For the browser's stack, the message is built up as it descends:

```txt
                    +------+
                    | HTTP |
                    +------+
              +-----+------+
              | TCP | HTTP |
              +-----+------+
         +----+-----+------+
         | IP | TCP | HTTP |
         +----+-----+------+
+--------+----+-----+------+
| 802.11 | IP | TCP | HTTP |
+--------+----+-----+------+
```

The sender adds layers until the data is ready for the physical medium, and the receiver removes them until it reaches the application layer.

Link protocols add trailers as well as headers; 802.11 and Ethernet end each frame with a 4-byte checksum. Content is often encrypted or compressed, and messages are segmented and reassembled along the way.

The full round trip runs down the sending host's stack, across the physical medium, and back up the receiver's:

```mermaid
flowchart LR
    subgraph Sender[Sending host]
        direction TB
        AH[HTTP] --> AT[TCP] --> AI[IP] --> AW[802.11]
    end
    subgraph Receiver[Receiving host]
        direction TB
        BW[802.11] --> BI[IP] --> BT[TCP] --> BH[HTTP]
    end
    AW -->|bits on the physical medium| BW
```

Each layer on the way down adds its header, and each layer on the way up strips the matching header and hands the payload to the protocol its demultiplexing key names.

### Demultiplexing

A received message has to reach exactly the protocols that should process it. **Demultiplexing keys** in each header identify them. For a web request arriving in an Ethernet frame:

1. The Ethernet **EtherType** field, `0x0800`, says the payload is an IPv4 packet.
2. The IPv4 **protocol** field, `6`, says the payload is a TCP segment ([IANA protocol numbers](https://www.iana.org/assignments/protocol-numbers); UDP is `17`).
3. The TCP destination **port**, `80`, identifies the HTTP server. An established connection is matched on the four-tuple of addresses and ports, so many clients can share port 80.

### Advantages of layering

- **Modularity**: a layer can change without affecting the others, as long as its interface stays the same.
- **Abstraction**: each layer is a black box, so systems with different internals can interoperate.
- **Standardization**: each layer can be standardized and implemented by many vendors.

In ordinary traffic, a WiFi access point bridging a frame onto wired Ethernet replaces the 802.11 header with an Ethernet header and leaves the IP packet unchanged. A router also decrements the IP time-to-live field, and a home router doing address translation rewrites addresses and ports.

### Disadvantages of layering

- **Overhead**: every layer adds header bytes, so the relative overhead is largest for small messages.
- **Hidden information**: each layer hides detail from the layer above. That complicates debugging. It also prevents one layer from using information held by another, for example an application that requires the network latency, or a network that requires application priorities for QoS.

Over Ethernet, the minimum TCP and IPv4 headers are 20 bytes each. The frame adds a 14-byte header and a 4-byte trailer, 58 bytes in all. One byte of data, such as a keystroke in a remote terminal, makes a 59-byte frame, which is padded to Ethernet's 64-byte minimum. Application data is then 1.6% of the frame. A full-size segment carries 1460 bytes in a 1518-byte frame, or 96%.

## OSI layers

The OSI reference model splits the stack into seven layers.

- **Application**: services for end-user programs. HTTP, FTP, SMTP, POP3, IMAP, DNS, DHCP.
- **Presentation**: how application data is represented, such as character sets and encodings like ASN.1; many textbooks add encryption and compression.
- **Session**: organizes the dialogue between two applications, with checkpoints for resuming an interrupted exchange. NetBIOS.
- **Transport**: end-to-end delivery between processes, with reliability where the protocol provides it. TCP, UDP.
- **Network**: routing and addressing across networks; reads the IP address of a packet. Routers and layer 3 switches operate at this layer.
- **Data link**: framing and delivery across one link; reads the MAC address of a frame. Switches and bridges operate at this layer.
- **Physical**: moves bits over a physical medium. Hubs, repeaters, cables.

## The Internet protocol stack

The Internet stack has four layers ([RFC 1122 §1.1.3](https://www.rfc-editor.org/rfc/rfc1122.html#section-1.1.3)) and no separate presentation or session layer. RFC 1122 describes its application layer as combining the functions of OSI's application and presentation layers. Applications implement any session functions themselves.

```txt
+-------------+---------------+
| Application | SMTP, HTTP,   |
|             | RTP, DNS      |
+-------------+---------------+
| Transport   | TCP, UDP      |
+-------------+---------------+
| Internet    | IP            |
+-------------+---------------+
| Link        | Ethernet, DSL,|
|             | 3G/4G, WiFi   |
+-------------+---------------+
```

CSE 461, following Tanenbaum and Wetherall, uses a five-layer reference model that splits the Internet link layer in two:

- **Application**: programs that use network services
- **Transport**: end-to-end data delivery
- **Network**: data delivery across multiple networks
- **Link**: sends frames over one or more links
- **Physical**: sends bits using physical signals

## Related notes

- [[systems/networks/0-foundation/2-physical-layer|the physical layer]]
- [[systems/networks/0-foundation/3-performance|performance]]
- [[systems/networks/2-direct-links/framing|framing]]
- [[systems/networks/4-transport/transport-overview|the transport layer]]
