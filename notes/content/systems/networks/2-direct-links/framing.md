---
title: Framing in Network Protocols
aliases:
  - networks/2-direct-links/framing
category: Networks
tags:
  - framing
  - byte-stuffing
  - bit-stuffing
  - ppp
  - hdlc
  - sonet
date: 2024-01-15
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: The marking of frame boundaries in a bit stream by link protocols, covering byte-oriented framing (length fields, sentinels, PPP), bit-oriented framing (HDLC and bit stuffing), and clock-based framing (SONET).
sources:
  - title: "Computer Networks: A Systems Approach (Peterson and Davie)"
    url: https://book.systemsapproach.org/
    type: textbook
---

Framing is the link-layer function of delimiting frames within the stream of bits that the physical layer delivers, so that the receiver can determine where each frame begins and ends.

The receiver must find the boundaries from the bits alone, and find them again after an error. Following Peterson and Davie, framing schemes fall into three families: byte-oriented, bit-oriented, and clock-based.

## Byte-oriented framing

Byte-oriented framing, one of the oldest approaches, treats a frame as a sequence of bytes. IBM's BISYNC, the DDCMP protocol of DEC's DECNET, and PPP all frame this way.

### Length field approach

DDCMP puts the frame's byte count in the header, and the receiver counts bytes until the frame is done. If an error corrupts the count, the receiver collects the wrong number of bytes, the CRC marks the frame as bad, and the receiver waits for the next SYN character to resynchronize. This is a framing error, and it can cost the following frame as well.

### Sentinel approach and byte stuffing

BISYNC instead marks frame boundaries with special characters: SYN to synchronize, then STX (start of text) and ETX (end of text) around the data. The payload can contain the same characters, so the sender inserts an escape character, DLE, before any sentinel byte that appears in the data, as C strings escape a quote with a backslash. This is byte stuffing (also called character stuffing).

> [!example] Byte stuffing trace
> With STX marking frame start, ETX marking frame end, and DLE as the escape byte, a payload that contains ETX is stuffed by the sender:
>
> ```txt
> payload:  A  ETX  B
> on wire:  STX  A  DLE  ETX  B  ETX
> ```
>
> The receiver strips the DLE and keeps the following ETX as data; the unescaped ETX ends the frame. A DLE in the payload is itself escaped as DLE DLE.

### PPP

PPP carries IP packets over point-to-point links. Its frame layout is:

```txt
Flag | Address | Control | Protocol | Payload  | Checksum | Flag
 8   |    8    |    8    |   16     | variable |  16/32   |  8   (bits)
```

The flag, 01111110 (0x7E), delimits frames; one flag between two frames ends one and starts the next. Address and Control normally hold 0xFF and 0x03, Protocol identifies the carried protocol (such as IP), the payload is at most 1500 bytes by default, and the checksum is a 2-byte (default) or 4-byte CRC.

On byte-oriented links PPP uses byte stuffing with the escape byte 0x7D. The sender replaces each 0x7E or 0x7D in the frame with 0x7D followed by the original byte XORed with 0x20 (RFC 1662). The flag 0x7E is sent as `7D 5E`, and 0x7D as `7D 5D`. By default the control characters 0x00 to 0x1F are escaped too. On synchronous bit-serial links PPP uses HDLC bit stuffing instead.

The Link Control Protocol (LCP), whose messages travel inside PPP frames, negotiates these sizes and defaults and establishes the link.

## Bit-oriented framing (HDLC)

Bit-oriented protocols treat the frame as a bit stream and ignore byte boundaries. IBM's SDLC is an example; ISO later standardized it as HDLC.

HDLC marks both the start and end of a frame with the bit sequence 01111110 and sends the same sequence while the link is idle. The payload can contain the flag, possibly across a byte boundary, and bit stuffing prevents it from appearing in the transmitted body.

### Bit stuffing

The sender inserts a 0 after every five consecutive 1s in the body. After five 1s, the receiver examines the next bit. A 0 was stuffed and is removed. After a 1, one more bit decides: a 0 completes the flag 01111110, ending the frame, and a 1 makes seven consecutive 1s, which no correct frame contains, so the receiver discards the frame and waits for the next flag.

> [!example] Bit stuffing trace
> A payload containing the flag pattern 01111110 cannot be sent unmodified, because the receiver would end the frame early. After five 1s the sender stuffs a 0:
>
> ```txt
> payload:  0 1 1 1 1 1 1 0
> on wire:  0 1 1 1 1 1 0 1 0
> ```
>
> The receiver counts five 1s, sees a 0 next, and deletes it, recovering the original bits. Only the actual flag arrives with six consecutive 1s.

## Frame size and stuffing overhead

With stuffing, frames with equal payload sizes can differ in length on the wire. The overhead depends on the payload:

- Bit stuffing adds at most one bit per five payload bits (20%, for a payload of all 1s). For random bits, a stuffed 0 follows on average every 62 payload bits ($2^6 - 2$, the expected number of fair coin flips needed to see five 1s in a row), an overhead of about 1.6%.
- Byte stuffing with two escaped values (ETX and DLE, or 0x7E and 0x7D in PPP) doubles a payload made entirely of those bytes (100%). For random bytes the overhead is $2/256 \approx 0.8\%$.

Clock-based protocols use fixed-length frames instead.

## Clock-based framing (SONET)

The Synchronous Optical Network (SONET) standard handles framing, encoding, and multiplexing over optical fiber. Its frames have a fixed length, so no stuffing is needed.

An STS-1 frame, the lowest SONET rate, is 9 rows of 90 bytes, 810 bytes in all, and one frame is sent every 125 µs. That gives the STS-1 rate: $810 \times 8 \text{ bits} \times 8000 \text{ frames/s} = 51.84$ Mbps. The first two bytes of each frame hold a fixed framing pattern. The pattern can also occur in the payload, so the receiver declares sync only after seeing it 810 bytes apart several times in a row.

To provide enough signal transitions for clock recovery, the payload is scrambled by XOR with a fixed 127-bit pseudorandom sequence.

### Multiplexing and concatenation

SONET rates are integer multiples of STS-1, up to STS-768 (39,813.12 Mbps), and a frame lasts 125 µs at every rate. An STS-3 frame is therefore $3 \times 810 = 2430$ bytes, three STS-1 frames byte-interleaved so that each channel arrives at a steady rate. When the payload is to be one high-rate channel, the payloads are concatenated, written STS-Nc; an STS-3c is one 155.52 Mbps channel rather than three 51.84 Mbps channels sharing a fiber.

The payload may float across frame boundaries, with a pointer in the overhead giving the byte where it begins. The pointer absorbs small differences between a node's clock and that of the incoming signal, which simplifies clock synchronization across a carrier's network.

## Related notes

- [[systems/networks/2-direct-links/errors|error detection]]
- [[systems/networks/2-direct-links/multiple-access|multiple access]]
- [[systems/networks/1-physical/coding-and-modulation|coding and modulation]]
