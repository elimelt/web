---
title: The Physical Layer
aliases:
  - networks/0-foundation/2-physical-layer
category: Networks
tags:
  - physical-layer
  - modulation
  - coding
  - clock-recovery
  - latency
date: 2024-01-05
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: How a sender turns bits into a signal and a receiver keeps time with it, from NRZ through Manchester and 4B/5B to modulated carriers, and how long a message takes to cross a link with store-and-forward and cut-through switching.
sources:
  - title: UW CSE 461 Computer Networks
    url: https://courses.cs.washington.edu/courses/cse461/
    type: course
  - title: "Computer Networks: A Systems Approach (Peterson and Davie)"
    url: https://book.systemsapproach.org/
    type: textbook
---

A voltage on a wire and a radio wave are both analog signals, while every layer above the physical layer exchanges bits. To carry bits across, sender and receiver agree on a scheme that maps bits to signal levels, and the receiver recovers the sender's symbol timing so that it samples each level at the right instant.

The physical layer specifies these conversions, along with the delays a message incurs in crossing a link. [[systems/networks/1-physical/coding-and-modulation|Coding and modulation]] treats the schemes in more detail.

## Coding and modulation

A modem (modulator-demodulator) converts between digital and analog signals.

### A simple coding

**NRZ** (non-return-to-zero) coding represents 1 by a positive voltage and 0 by a negative voltage. Each time interval carries one **symbol**, and the receiver samples once per symbol.

NRZ carries 1 bit per symbol. $N$ bits per symbol require $2^N$ voltage levels. Within the same voltage range those levels sit closer together, and less noise suffices to cause a misread. With four levels each symbol carries 2 bits, and adjacent levels are one third as far apart as the two NRZ levels.

### Clock recovery

The receiver synchronizes its clock on signal transitions. A long run of identical bits in NRZ has none. The receiver's clock then drifts relative to the sender's, and the receiver loses track of symbol boundaries.

Return-to-zero (RZ) coding sends each bit at its NRZ level for the first half of the bit time and at zero for the second half. Each column is half a bit time:

```txt
bit    0     1     1     1     0
NRZ  -V -V +V +V +V +V +V +V -V -V
RZ   -V  0 +V  0 +V  0 +V  0 -V  0
```

Across the three 1s NRZ has no transition, while RZ has two per bit and needs twice the signaling rate. **Manchester** coding, used by 10 Mbit/s Ethernet, doubles the rate as well. It sends the XOR of the data and the clock, which puts a transition in the middle of every bit, and it signals at 20 Mbaud.

Other codes guarantee transitions with less overhead. One maps bit patterns to longer codewords that cannot form long runs. In **4B/5B**, every 4 data bits become a 5-bit codeword with at most one leading 0 and at most two trailing 0s. The line then never carries more than three 0s in a row ([Peterson and Davie §2.2](https://eng.libretexts.org/Bookshelves/Computer_Science/Networks/Book:_Computer_Networks_-_A_Systems_Approach_(Peterson_and_Davie)/02:_Direct_Connections/2.02:_Encoding)). The codewords are sent with NRZI, which signals a 1 as a transition, so runs of 1s also carry transitions. The overhead is 25%, and 100 Mbit/s Ethernet over fiber (100BASE-FX) signals at 125 Mbaud.

Another approach XORs the data with a pseudorandom sequence known to both ends. Long runs become improbable, though still possible.

### Modulation vs. coding

With **coding**, the signal is placed directly on the wire. Radio cannot work this way, because an antenna radiates efficiently only at wavelengths comparable to its size and transmitters sharing the air must each stay in an assigned frequency band. Wireless links instead use **modulation**, which carries data by varying the amplitude, frequency or phase of a carrier wave. The unmodulated signal is the **baseband** signal and the modulated one the **passband** signal.

Examples:

- Amplitude shift keying: on-off keying of a laser in short-reach fiber links
- Frequency shift keying: Bluetooth Basic Rate (Gaussian FSK, 1 Mbit/s)
- Phase shift keying: Zigbee (IEEE 802.15.4) in the 2.4 GHz band (offset QPSK)

Modern Wi-Fi splits its channel into many subcarriers (OFDM), each carrying QAM symbols that vary amplitude and phase together, up to 12 bits per symbol in 802.11be.

Either way, the scheme is a convention shared by sender and receiver for representing digital data as an analog signal.

## Simple link model

The model describes a link by its **rate** (bandwidth, capacity, speed) in bits per second and its **delay**, the time a signal takes to cross it. Whether the link is shared (broadcast) and its error rate also matter.

### Message latency

**Latency**, the time a message takes to cross a link, is the sum of two delays. The **transmission delay** $T$ is the time to put $L$ bits on a link of rate $R$. The **propagation delay** $P$ is the time for a signal to cross distance $D$ at speed $S$. Signals in copper and fiber travel at roughly $\frac{2}{3}c \approx 2 \times 10^8$ m/s ([velocity factor](https://en.wikipedia.org/wiki/Velocity_factor) 0.64 in Cat 5e, 0.67 in fiber):

$$
\begin{aligned}
T &= \frac{L}{R}, \qquad P = \frac{D}{S} \approx \frac{3D}{2c}, \\
\text{latency} &= T + P = \frac{L}{R} + \frac{3D}{2c}.
\end{aligned}
$$

#### Example

Consider a long-haul link with $R = 10$ Mbit/s and $P = 50\text{ ms}$ (about 10,000 km of fiber) and a message of $L = 1$ MB:

```txt
L = 1 MB = 8 Mb
T = 8 Mb / 10 Mbps = 0.8 s
latency = 0.8 s + 0.05 s = 0.85 s
```

Transmission delay is 0.8 s of that total. A 1250-byte packet on the same link has $T = 1$ ms and a latency of 51 ms, mostly propagation. The two terms are equal when $L = R \cdot P = 500$ kbit, the link's [[systems/networks/0-foundation/3-performance#Bandwidth-delay product|bandwidth-delay product]]. A faster link shrinks $T$ but not $P$: at 1 Gbit/s the 1 MB message takes 58 ms.

### Cut-through routing

Store-and-forward switching incurs the full transmission delay at every hop, because each node buffers the whole message before forwarding it. For a 1500-byte frame at 1 Gbit/s that is 12 µs per hop.

Cut-through routing begins forwarding as soon as the destination address arrives. In Ethernet that is the first 6 bytes of the header, 48 ns at 1 Gbit/s. If the output link is busy, the frame is stored instead. Frames leave before their checksum can be verified, so a corrupted frame travels on until some node checks its CRC and drops it.

## Related notes

- [[systems/networks/1-physical/coding-and-modulation|coding and modulation]]
- [[systems/networks/0-foundation/information-theory|information theory]]
- [[systems/networks/0-foundation/3-performance|performance]]
