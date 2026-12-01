---
title: Wireless Media and Access Protocols
aliases:
  - networks/2-direct-links/wireless
category: Networks
tags:
  - wireless
  - hidden-terminal
  - exposed-terminal
  - maca
  - 802.11
  - csma-ca
date: 2024-02-07
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Why carrier sense fails over the air, hidden and exposed terminals, MACA's RTS/CTS handshake, 802.11 CSMA/CA timing and addressing, and the centralized cellular MAC.
sources:
  - title: "Computer Networks: A Systems Approach (Peterson and Davie)"
    url: https://book.systemsapproach.org/
    type: textbook
  - title: "Karn (1990), MACA: A New Channel Access Method for Packet Radio"
    url: https://web.tapr.org/meetings/CNC_1990/CNC1990-MACA-KA9Q.pdf
    type: paper
  - title: "Bharghavan, Demers, Shenker and Zhang (1994), MACAW: A Media Access Protocol for Wireless LANs"
    url: https://doi.org/10.1145/190809.190334
    type: paper
  - title: "Jain, Wireless LANs (WUSTL CSE 574 slides)"
    url: https://classes.engineering.wustl.edu/~jain/cse574-20/ftp/j_05lan.pdf
    type: course
  - title: UW CSE 461 Computer Networks
    url: https://courses.cs.washington.edu/courses/cse461/
    type: course
---

Wireless multiple access is the coordination of transmissions among nodes that share a radio channel. Wired [[systems/networks/2-direct-links/multiple-access|multiple access]] relies on carrier sense, which is unreliable over the air because a sender cannot observe the channel at the receiver.

The resulting failures are the hidden and exposed terminal problems. MACA and 802.11 address the first with an RTS/CTS handshake, and cellular networks avoid both by scheduling transmissions centrally.

## Why wireless is different

The wireless medium is a region of space rather than a wire with two ends. Signal strength falls off quickly with distance, so conditions at the sender indicate little about those at the receiver, where collisions occur. A radio's own transmission also swamps any distant signal at its antenna, so a node cannot listen while it transmits, and Ethernet-style collision detection is not possible.

## Hidden terminal problem

Two nodes, A and C, are out of range of each other and both in range of B between them. Each senses an idle channel, so both transmit, and their frames collide at B. Carrier sense reports the channel as idle although it is busy at the receiver.

```mermaid
flowchart LR
    A((A)) -->|frame| B((B))
    C((C)) -->|frame| B
    A -.-|out of range, cannot hear each other| C
    style B fill:#f9d0d0,stroke:#c00
```

## Exposed terminal problem

Two nearby senders, B and C, send to different receivers, A and D, where A is out of range of C and D is out of range of B. Each sender hears the other and defers, even though both transmissions would have succeeded. Here carrier sense errs the other way, wasting capacity instead of causing collisions.

```mermaid
flowchart LR
    B((B)) -->|to A| A((A))
    C((C)) -->|to D| D((D))
    B ---|hear each other| C
    style A fill:#e8f5e9,stroke:#2e7d32
    style D fill:#e8f5e9,stroke:#2e7d32
```

## Multiple Access with Collision Avoidance (MACA)

MACA ([Karn, 1990](https://web.tapr.org/meetings/CNC_1990/CNC1990-MACA-KA9Q.pdf)) replaces carrier sense with a short handshake.

1. **Request to Send (RTS)**: the sender asks the receiver for the channel, stating the data length.
2. **Clear to Send (CTS)**: the receiver grants it, echoing the length.
3. **Data**: the sender transmits while nodes that heard the CTS stay silent for the frame's duration.

A hidden terminal hears the receiver's CTS even though it cannot hear the sender, and defers. RTS frames can still collide, but they are short, so a collision wastes little channel time.

```mermaid
sequenceDiagram
    participant A as A (sender)
    participant B as B (receiver)
    participant C as C (hidden from A)

    A->>B: RTS with frame size
    B->>A: CTS echoing frame size
    Note over C: hears the CTS, stays silent for the frame duration
    A->>B: Data
```

An exposed terminal hears the RTS but no CTS, so in Karn's design it may transmit. Once receivers acknowledge each frame, as in MACAW ([Bharghavan et al., 1994](https://doi.org/10.1145/190809.190334)) and 802.11, the exposed terminal's frame would collide with the ACK returning to that sender, so it must defer after all.

## 802.11 (WiFi)

Clients connect to a wired network through an **access point (AP)**.

### Physical layer

- Unlicensed 2.4 GHz (802.11b/g/n) and 5 GHz (802.11a/n/ac) bands, with 20 MHz channels that 802.11n and later can bond.
- 802.11a/g use OFDM, picking the modulation and error-correcting code rate per frame from the SNR, for 6 to 54 Mbps. The older 802.11b uses direct-sequence spread spectrum at up to 11 Mbps.
- 802.11n adds MIMO: several antennas send parallel streams on one channel.

### Link layer

Multiple access is [[systems/networks/2-direct-links/multiple-access#csmaca-avoid-collisions-you-cannot-hear|CSMA/CA]]. A sender cannot detect collisions, so the receiver acknowledges every frame and the sender retransmits ([[systems/networks/2-direct-links/retransmission|ARQ]]) when no ACK arrives. A 32-bit CRC detects errors.

**Worked example.** 802.11a uses 9 µs slots, a short interframe space (SIFS) of 16 µs before an ACK, and a longer DIFS (SIFS plus two slots, 34 µs) before new contention. A station waits for the channel to be idle for a DIFS, draws a backoff from $\{0, \dots, 15\}$, say 6, and counts down one per idle slot. If another frame starts after 4 slots, the counter freezes at 2 and resumes after the next idle DIFS. At 0 the station sends, and the receiver answers after only a SIFS. Since SIFS is shorter, no contender can take the channel between a frame and its ACK. A missing ACK doubles the window to 31, then 63, up to 1023.

Carrier sense is also virtual. Every frame carries a **Duration** field covering the rest of its exchange; stations that overhear it set a **network allocation vector (NAV)** timer and treat the channel as busy until it expires. An RTS covers the CTS, data and ACK, so an exposed station that hears only the RTS defers too. RTS/CTS is optional and applies only to frames above a configurable size, since it adds two frames per transmission.

Frames name both the relaying AP and the endpoint. A laptop sending to a router on the wired side sets the To DS bit and puts the AP's address in Address 1, its own in Address 2, and the router's in Address 3. A fourth address field is used only for frames relayed between APs.

## Centralized MAC: cellular

Cellular runs on licensed spectrum, which is scarce and regulated, so control is centralized. The base station schedules the mobiles' transmissions, so data never contends for the channel and capacity can be reserved.

GSM combines FDMA and TDMA: each 200 kHz carrier carries frames of eight time slots, 4.615 ms per frame. A mobile requests a slot on a random access channel, retrying after a random delay on collision, and the base station assigns it one. LTE keeps the centralized design with OFDMA, assigning each mobile a set of subcarriers every millisecond.

## Related notes

- [[systems/networks/2-direct-links/multiple-access|multiple access]]
- [[systems/networks/1-physical/media|media]]
- [[systems/networks/2-direct-links/retransmission|retransmission]]
