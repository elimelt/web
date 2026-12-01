---
title: Switched Ethernet
aliases:
  - networks/2-direct-links/switching
category: Networks
tags:
  - ethernet
  - switching
  - mac-address
  - forwarding-table
  - spanning-tree
  - sdn
date: 2024-02-07
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: The forwarding of frames by L2 switches, covering learning switches and their forwarding tables, the distributed spanning tree algorithm, switch implementation from software to NPUs, and the SDN split between control and data planes.
sources:
  - title: "Computer Networks: A Systems Approach (Peterson and Davie)"
    url: https://book.systemsapproach.org/
    type: textbook
  - title: "RFC 1493: Definitions of Managed Objects for Bridges"
    url: https://www.rfc-editor.org/rfc/rfc1493
    type: rfc
---

An Ethernet switch is a link-layer (L2) device that forwards each frame from the port on which it arrives to the port associated with the frame's destination MAC address.

Modern Ethernet is switched. Each host has a point-to-point link to a switch, in place of a shared cable on which hosts arbitrate access with [[systems/networks/2-direct-links/multiple-access|CSMA/CD]].

## Learning switches

**L2 switches** connect devices inside enterprise and university networks. Historically a switch acted as a *bridge* joining multiple Ethernet segments.

A **learning switch** builds its forwarding table from traffic. When a frame arrives, the switch records the source MAC address and the arrival port. To forward a frame, it looks up the destination MAC address in the table and sends the frame out the recorded port. If the destination is not in the table, it floods the frame out every port except the one it arrived on. In a loop-free topology flooding always delivers the frame, at the cost of bandwidth on every other port, so the table is an optimization that the switch can rebuild at any time.

For example, a switch with an empty table has hosts A, B and C on ports 1, 2 and 3. A sends a frame to B: the switch records A on port 1, finds no entry for B, and floods the frame to ports 2 and 3. B replies: the switch records B on port 2 and sends the reply out port 1 only. Later frames between A and B never reach C.

Each entry has a time to live that every frame from that source resets, and a background routine deletes entries that expire, so a host that moves to another port is relearned there. A full table drops new entries, which is safe because unknown destinations are flooded. The following table-update code is adapted from [Peterson and Davie](https://book.systemsapproach.org/internetworking/ethernet.html), who expire entries after 120 s; IEEE 802.1D recommends 300 s ([RFC 1493](https://www.rfc-editor.org/rfc/rfc1493)).

```c
#define BRIDGE_TAB_SIZE   1024  /* max size of bridging table */
#define MAX_TTL           120   /* time (in seconds) before an entry is flushed */

typedef struct {
    MacAddr     destination;    /* MAC address of a node */
    int         ifnumber;       /* interface to reach it */
    u_short     TTL;            /* time to live */
    Binding     binding;        /* binding in the Map */
} BridgeEntry;

int     numEntries = 0;
Map     bridgeMap = mapCreate(BRIDGE_TAB_SIZE, sizeof(BridgeEntry));

void
updateTable (MacAddr src, int inif)
{
    BridgeEntry       *b;

    if (mapResolve(bridgeMap, &src, (void **)&b) == FALSE )
    {
        /* this address is not in the table, so try to add it */
        if (numEntries < BRIDGE_TAB_SIZE)
        {
            b = NEW(BridgeEntry);
            b->binding = mapBind( bridgeMap, &src, b);
            /* use source address of packet as dest. address in table */
            b->destination = src;
            numEntries++;
        }
        else
        {
            /* can't fit this address in the table now, so give up */
            return;
        }
    }
    /* reset TTL and use most recent input interface */
    b->TTL = MAX_TTL;
    b->ifnumber = inif;
}
```

## Distributed spanning tree algorithm

Ethernet frames carry no hop count, so in a topology with loops a flooded frame circulates indefinitely, and every switch with more than two ports multiplies it. The switches therefore agree on a spanning tree of the topology and forward only along it. The algorithm, due to [Radia Perlman](https://book.systemsapproach.org/internetworking/ethernet.html) and the basis of the IEEE 802.1 spanning tree protocol, needs no central coordination.

Initially every switch assumes it is the root. Switches send **configuration messages** out every port, each containing:

- the ID of the sender
- the ID of what the sender believes is the root
- the sender's distance (in hops) from that root

On each port, a switch keeps the best message it has heard, compared in this order:

- lower root ID
- equal root IDs, lower distance
- equal root IDs and distances, lower sender ID

Once any port hears of a root with a lower ID than its own, a switch stops claiming to be the root. The port with the best message becomes its **root port**, its path toward the root, and the switch advertises that message's root with the distance increased by one and its own ID as sender. On each other port it keeps sending only while its own message is better than the one heard there, which makes it that port's **designated switch**. Data frames are forwarded only on root ports and designated ports; all other ports are blocked. In steady state only the root originates configuration messages, and the other switches forward them down the tree.

On a triangle of switches, the smallest topology with a loop, the lowest-ID switch becomes root and one link is blocked:

```mermaid
flowchart TD
    S1[S1, lowest ID, elected root]
    S2[S2]
    S3[S3]
    S1 ---|on the tree| S2
    S1 ---|on the tree| S3
    S2 -. blocked, loop broken .- S3
    style S1 fill:#e8f5e9,stroke:#2e7d32
```

S2 and S3 each have their root port toward S1. On the link between S2 and S3, both advertise root S1 at distance 1, so the tie goes to the lower sender ID: S2 is designated and S3 blocks its port. Frames between S2 and S3 then travel through the root, which is the cost of a loop-free topology. The root keeps sending configuration messages periodically. A switch that stops receiving them for a timeout claims to be the root again, and the rerun can reopen a blocked port around a failed link.

In the 802.1D protocol, a bridge ID is a configurable two-octet priority followed by the switch's MAC address ([RFC 1493](https://www.rfc-editor.org/rfc/rfc1493)), so an administrator can choose the root, and distance is a sum of per-port path costs in place of hops.

The per-switch logic, with the timeouts omitted:

```c
// Pseudocode for one switch in the distributed spanning tree algorithm

#define NPORTS 8

struct config {
    int root;                  // ID of the switch the sender believes is the root
    int distance;              // sender's distance to that root
    int sender;                // ID of the sender
};

int my_id;
struct config mine;            // what this switch advertises; initially {my_id, 0, my_id}
struct config heard[NPORTS];   // best message heard on each port; initially worse than any
int root_port = -1;            // -1 while this switch believes it is the root

// lower root, then lower distance, then lower sender
int
better(struct config *a, struct config *b)
{
    if (a->root != b->root)         return a->root < b->root;
    if (a->distance != b->distance) return a->distance < b->distance;
    return a->sender < b->sender;
}

void
receive(struct config *m, int port)
{
    if (better(m, &heard[port]))
        heard[port] = *m;

    root_port = -1;
    for (int p = 0; p < NPORTS; p++)
        if (heard[p].root < my_id && (root_port < 0 || better(&heard[p], &heard[root_port])))
            root_port = p;

    if (root_port >= 0)        // relay the root's message one hop farther
        mine = (struct config){ heard[root_port].root, heard[root_port].distance + 1, my_id };
}

// send mine, and forward data frames, on this port?
int
designated(int port)
{
    return port != root_port && better(&mine, &heard[port]);
}
```

## Implementation

A switch can be as simple as a general-purpose processor with multiple network interfaces. High-end switches add hardware acceleration. Switches and routers share enough implementation that one forwarding device can be configured as an L2 switch, an L3 router, or both. [Peterson and Davie](https://book.systemsapproach.org/internetworking/impl.html) cover switch implementation in detail.

### Software switches

A software switch is limited by memory bandwidth, because every packet passes into and out of main memory. With minimum-sized packets, per-packet processing such as header parsing dominates instead, and the most expensive per-packet operation is typically the forwarding-table lookup. Control logic such as the spanning tree algorithm runs outside the per-packet path.

### Bare-metal switches

The split between the **control plane** (background processing) and the **data plane** (per-packet processing) is the organizing principle of modern switch design. Domain-specific processors now deliver ASIC-level forwarding performance with software-level programmability.

Bare-metal switches built on Network Processing Units (NPUs) are a common form. An NPU is optimized for parsing packet headers and making forwarding decisions, at rates measured in Tbps. Internally it combines fast SRAM, TCAM for bit-pattern matching, and a multi-stage forwarding pipeline that keeps many packets in flight at once.

### Software defined networking

Software defined networking (SDN) decouples the control plane from the data plane. [[systems/networks/3-network/routing|Routing]] algorithms run as software on servers, and the forwarding decisions they compute are installed in bare-metal switches. OpenFlow was the first standard interface between the two planes, so any implementation of the control plane can drive any implementation of the data plane.

A logically centralized control plane can then drive a distributed data plane, and each side scales independently; cloud providers run SDN inside their datacenters and across their backbones for this reason. The Network Operating System (NOS) makes the model practical. It detects network changes and exposes an abstract network map, so control applications can compute globally optimized behavior on a graph rather than programming individual devices.

## Related notes

- [[systems/networks/2-direct-links/multiple-access|multiple access]]
- [[systems/networks/2-direct-links/framing|framing]]
- [[systems/networks/3-network/routing|routing]]
