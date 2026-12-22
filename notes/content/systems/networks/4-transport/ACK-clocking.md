---
title: Sliding Window Ack Clock
aliases:
  - networks/4-transport/ACK-clocking
category: Networks
tags:
  - sliding-window
  - ack-clocking
  - tcp
  - congestion-control
date: 2024-02-25
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: How returning ACKs make a sliding window sender space its segments at the bottleneck's packet time, the standing queue a large window leaves at the bottleneck, when the clock fails, and why this pacing does not protect an overloaded receiver.
sources:
  - title: "CSE 461: Computer Networks, University of Washington"
    url: https://courses.cs.washington.edu/courses/cse461/
    type: lecture
  - title: "Computer Networks: A Systems Approach"
    url: https://book.systemsapproach.org/
    type: textbook
  - title: "Jacobson and Karels (1988), Congestion Avoidance and Control"
    url: https://ee.lbl.gov/papers/congavoid.pdf
    type: paper
  - title: "Zhang, Shenker and Clark (1991), Observations on the Dynamics of a Congestion Control Algorithm: The Effects of Two-Way Traffic"
    url: https://groups.csail.mit.edu/ana/Publications/PubPDFs/Observations%20on%20the%20Dynamics%20of%20a%20Congestion%20Control%20Algorithm.pdf
    type: paper
  - title: "RFC 5681: TCP Congestion Control"
    url: https://www.rfc-editor.org/rfc/rfc5681
    type: spec
---

A sender on a 1 Gb/s link transmits a 1500-byte segment in 12 µs. If its path crosses a 10 Mb/s bottleneck, then after its first window it sends one segment every 1.2 ms, the bottleneck's packet time, although it never measures the bottleneck. The returning acknowledgments set that pace, and the mechanism is called the ACK clock.

A sliding window sender releases a new segment only when an acknowledgment arrives, and so it comes to space its segments at the packet time of the slowest link on its path. [Jacobson and Karels (1988)](https://ee.lbl.gov/papers/congavoid.pdf) call such a protocol "self clocking".

## How the bottleneck sets the spacing

Suppose the sender is attached to a fast link and the path crosses a slow link downstream. The first window leaves back to back and arrives at the slow link faster than the link can forward it. It queues there and leaves spaced at the slow link's packet time.

The receiver generates ACKs with that same spacing. An ACK is smaller than a data segment, so a gap wide enough for a segment on the bottleneck is wide enough for its ACK, and the spacing survives the return path (Jacobson and Karels, Fig. 1). When those ACKs arrive, the sender releases new segments one per ACK, already spaced to match the bottleneck. The bottleneck spreads out the first burst once, and the ACK clock reproduces that spacing at the sender for the rest of the transfer.

```mermaid
sequenceDiagram
    participant S as Sender (fast link)
    participant Q as Bottleneck router
    participant R as Receiver

    Note over S,Q: First window leaves back to back
    S->>Q: segments 1, 2, 3 in a burst
    Note over Q: Queue drains at the slow link rate
    Q->>R: segment 1
    Q->>R: segment 2 (spaced out)
    Q->>R: segment 3 (spaced out)
    R-->>S: ACK 1
    Note over S: Each ACK releases one new segment
    S->>Q: segment 4
    R-->>S: ACK 2
    S->>Q: segment 5
    Note over S,R: Sender now transmits at the bottleneck spacing
```

Each ACK for new data advances the [[algorithms/practice/sliding-window|sliding window]] and lets one new segment enter the network. Jacobson and Karels describe this as "conservation of packets": in equilibrium, a new packet enters only when an old one leaves. ACKs return at the rate at which the bottleneck link delivers data, so the network sets the sender's timing.

The clock counts data acknowledged, not ACK packets. A receiver using delayed ACKs acknowledges every second full-sized segment ([RFC 5681 §4.2](https://www.rfc-editor.org/rfc/rfc5681#section-4.2)), and each such ACK releases two segments. During slow start each ACK also grows the window, releasing one extra segment. Transmissions remain tied to ACK arrivals in both cases.

## Window and rate

While the ACK clock sets the spacing of segments, the window sets how many are in flight, so the sender's average rate is $\min(W/\mathrm{RTT},\ C)$, where $W$ is the window in bits and $C$ is the bottleneck capacity. Only a window at least as large as the bandwidth-delay product, $C$ times the round-trip propagation delay, keeps the bottleneck busy.

### Worked example

Take the sender above, with 1500-byte segments (12,000 bits), a 10 Mb/s bottleneck and a 40 ms round-trip propagation delay. A segment takes 12 µs to transmit on the sender's 1 Gb/s link and 1.2 ms on the bottleneck. After the first window, ACKs arrive 1.2 ms apart and so do new segments. That is 12,000 bits per 1.2 ms, or 10 Mb/s.

The bandwidth-delay product is $10\ \text{Mb/s} \times 40\ \text{ms} = 400$ kbit, about 33 segments. With a window of 10 segments the sender sends 10 segments spaced 1.2 ms apart and then waits for the first ACK. It averages about 120 kbit per 40 ms, or 3 Mb/s.

With a window of 40 segments the bottleneck never idles. The roughly 7 segments beyond the bandwidth-delay product sit in the bottleneck queue and add about 8 ms of queueing delay.

When the window exceeds the bandwidth-delay product, the excess is the standing queue at the bottleneck. The ACK clock keeps arrivals evenly spaced, so bursts do not push the queue above that level and cause loss. TCP congestion control relies on this behavior.

## When the clock fails

At the start of a connection and after an idle period there are no ACKs to time new segments. [RFC 5681](https://www.rfc-editor.org/rfc/rfc5681#section-3.1) uses slow start to start the clock and, after idle, to restart it (§4.1).

ACKs that share a congested reverse path with data can queue behind data packets in a group and leave spaced at the transmission time of an ACK. [Zhang, Shenker and Clark (1991)](https://groups.csail.mit.edu/ana/Publications/PubPDFs/Observations%20on%20the%20Dynamics%20of%20a%20Congestion%20Control%20Algorithm.pdf) call this ACK compression. The closely spaced ACKs release closely spaced data, and the bottleneck queue fluctuates rapidly.

After a retransmission timeout no ACKs are arriving at all, and the [[systems/networks/4-transport/TCP|TCP]] sender restarts from slow start.

## Problem at the receiver

An ACK reports that data arrived, not that the application has read it. Consider a receiver with a fixed pool of buffers. The application is expected to call `recv` to drain them, but nothing requires it to.

If the application stops reading, the buffers fill with segments the network delivered successfully, and every subsequent segment is dropped at the receiver. The sender then retransmits data that was never lost in the network.

Preventing this requires an explicit report from the receiver of the buffer space it has left. TCP carries this report as the receive window, described in [[systems/networks/4-transport/flow-control|flow control]].

## Related notes

- [[systems/networks/4-transport/flow-control|flow control]]
- [[systems/networks/4-transport/TCP|TCP]]
- [[algorithms/practice/sliding-window|Sliding Window Pattern]]
