---
title: Automatic Repeat reQuest (ARQ)
aliases:
  - networks/2-direct-links/retransmission
category: Networks
tags:
  - arq
  - stop-and-wait
  - sliding-window
  - go-back-n
  - sequence-numbers
  - timeouts
date: 2024-02-05
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Reliable delivery over a lossy link with ARQ. Stop-and-wait with its timeouts, one-bit sequence numbers and throughput limit of one frame per round trip, and the sliding window schemes that remove that limit.
sources:
  - title: "Computer Networks: A Systems Approach (Peterson and Davie)"
    url: https://book.systemsapproach.org/
    type: textbook
  - title: UW CSE 461 Computer Networks
    url: https://courses.cs.washington.edu/courses/cse461/
    type: course
---

Automatic Repeat reQuest (ARQ) is a family of error-control protocols in which the receiver acknowledges frames that arrive intact and the sender retransmits any frame whose acknowledgement (ACK) does not arrive before a timeout. [Peterson and Davie](https://book.systemsapproach.org/direct/reliable.html) use the term for the general strategy of implementing reliable delivery with acknowledgements and timeouts.

Frames are lost or corrupted in transit, and [[systems/networks/2-direct-links/errors|error detection]] only identifies that a frame is damaged; the receiver drops it. Retransmission is the mechanism by which the link recovers the dropped frame. Wired Ethernet leaves that recovery to higher layers. Wi-Fi, which loses frames more often than wired links, acknowledges each unicast data frame at the link layer and retransmits it when no ACK returns, and TCP applies the same idea end to end.

## Stop-and-wait

The simplest ARQ scheme sends one frame, waits for its ACK, and only then sends the next. If the timer expires first, it sends the same frame again. The diagram shows the normal case and the two failure cases that every ARQ scheme must handle:

```mermaid
sequenceDiagram
    participant S as Sender
    participant R as Receiver

    Note over S,R: normal case
    S->>R: Frame 0
    R-->>S: ACK 0

    Note over S,R: lost frame
    S-xR: Frame 1 (lost)
    Note over S: timeout
    S->>R: Frame 1 (retransmit)
    R-->>S: ACK 1

    Note over S,R: lost ACK
    S->>R: Frame 0
    R--xS: ACK 0 (lost)
    Note over S: timeout
    S->>R: Frame 0 (retransmit)
    Note over R: sequence number 0 repeats, discard duplicate, re-ACK
    R-->>S: ACK 0
```

> [!warning] Duplicate frames
> A lost ACK and a lost frame are indistinguishable to the sender, which retransmits in either case. Without sequence numbers the receiver would accept the retransmission as new data. The sequence number allows the receiver to discard the duplicate and acknowledge it again.

### Timeouts

A timeout that is too long leaves the link idle after a loss, and one that is too short causes the sender to retransmit frames that arrived correctly. The timeout must exceed one round trip: the frame's transmission and propagation time, the receiver's processing time, and the ACK's return. On a single link these are nearly constant, so the timeout can be set slightly above them. Over the Internet the round-trip time (RTT) varies with path and queueing, and TCP estimates it continuously to set its [[systems/networks/4-transport/TCP#Retransmission timeout|retransmission timeout]].

### Sequence numbers

Frames and ACKs both carry sequence numbers. The frame's number lets the receiver detect the duplicate in the lost-ACK case. The ACK's number matters when a timeout fires early. If ACK 0 is only delayed, the sender retransmits frame 0, then receives the delayed ACK 0 and sends frame 1. The receiver acknowledges the duplicate frame 0 with a second ACK 0, which the sender must not take as an acknowledgement of frame 1.

Stop-and-wait needs a single bit, alternating 0 and 1 (the alternating bit protocol). One bit suffices because only one frame is outstanding and a direct link does not reorder frames, so the receiver only has to distinguish the frame it last accepted from the next one.

### Throughput

The sender has at most one frame outstanding, so it sends at most one frame per RTT regardless of the link rate. Peterson and Davie give the example of a 1.5 Mbit/s link with a 45 ms RTT and 1 KB frames:

$$
\frac{1024 \times 8 \text{ bits}}{0.045 \text{ s}} = 182 \text{ kbit/s}
$$

This is about one eighth of the link's capacity. The link's [[systems/networks/0-foundation/3-performance#Bandwidth-delay product|bandwidth-delay product]] is $1.5 \times 10^6 \times 0.045 = 67{,}500$ bits, about 8 KB, so keeping it full requires about 8 frames in flight. In general a frame of $L$ bits occupies a link of rate $R$ for $L/R$ out of every $L/R + \text{RTT}$ seconds, so stop-and-wait uses the link fully only when the RTT is small compared with the transmission time of one frame.

### Stop-and-wait in code

The sketch below runs stop-and-wait over a simulated channel that drops each frame and each ACK independently with probability $p$. A round succeeds only when both survive, so each message takes $1/(1-p)^2$ transmissions on average, 1.5625 at $p = 0.2$.

```python
import random

class Receiver:
    def __init__(self):
        self.expected = 0  # sequence bit of the next new frame
        self.delivered = []

    def on_frame(self, seq, data):
        if seq == self.expected:  # new frame, not a duplicate
            self.delivered.append(data)
            self.expected ^= 1
        return seq  # ACK every frame, duplicates included

def send_all(messages, rx, p_loss, rng):
    """Each frame and each ACK is lost with probability
    p_loss. Returns the number of frames transmitted."""
    seq, sent = 0, 0
    for data in messages:
        while True:
            sent += 1
            if rng.random() < p_loss:  # frame lost, timeout
                continue
            ack = rx.on_frame(seq, data)
            if rng.random() < p_loss:  # ACK lost, timeout
                continue
            if ack == seq:  # matching ACK: next frame
                break
        seq ^= 1
    return sent

rx = Receiver()
msgs = list(range(100_000))
sent = send_all(msgs, rx, 0.2, random.Random(1))
assert rx.delivered == msgs  # each once, in order
print(sent / len(msgs))      # 1.56645
```

## Sliding window

Sliding window ARQ lets the sender have up to $w$ unacknowledged frames outstanding, so it sends up to $w$ frames per RTT. New frames are sent as ACKs return, so the window stays full:

```mermaid
sequenceDiagram
    participant S as Sender
    participant R as Receiver

    Note over S,R: window size 3, frames pipelined
    S->>R: Frame 0
    S->>R: Frame 1
    S->>R: Frame 2
    R-->>S: ACK 0
    Note over S: window slides, frame 3 may go
    S->>R: Frame 3
    R-->>S: ACK 1
    S->>R: Frame 4
    R-->>S: ACK 2
```

The schemes differ in how the receiver treats a frame that arrives after a gap. In **Go-Back-N** the receiver accepts frames only in order, so a lost frame forces the sender to retransmit it and every frame sent after it. In **Selective Repeat** the receiver buffers frames that arrive out of order and the sender retransmits only the lost one. With $k$-bit sequence numbers, Go-Back-N allows a window of up to $2^k - 1$ frames and Selective Repeat up to $2^{k-1}$. [[systems/networks/4-transport/flow-control#Sliding window ARQ|Flow control]] covers both schemes, the sequence number limits and TCP's version, with an interactive simulation.

## Related notes

- [[systems/networks/2-direct-links/errors|Error detection]]
- [[systems/networks/2-direct-links/framing|Framing]]
- [[systems/networks/4-transport/flow-control|Flow control]]
- [[systems/networks/4-transport/TCP|TCP]]
