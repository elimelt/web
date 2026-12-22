---
title: Media in Networks
aliases:
  - networks/1-physical/media
category: Networks
tags:
  - media
  - twisted-pair
  - coaxial-cable
  - fiber
  - wireless
  - attenuation
  - nyquist-limit
  - shannon-capacity
date: 2024-02-03
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: How twisted pair, coaxial cable, optical fiber and radio carry a signal and how attenuation and interference limit each, with the Nyquist and Shannon limits worked for a telephone line.
sources:
  - title: A Mathematical Theory of Communication (Shannon, 1948)
    url: https://people.math.harvard.edu/~ctm/home/text/others/shannon/entropy/entropy.pdf
    type: paper
  - title: "Computer Networks: A Systems Approach (Peterson and Davie)"
    url: https://book.systemsapproach.org/
    type: textbook
---

A transmission medium is the physical path along which a signal propagates from sender to receiver. Wired media guide the signal along a conductor or a glass fiber, and wireless media radiate it through space.

Media differ in data rate, reach, susceptibility to interference and cost. Rate and reach are limited by **attenuation**, the loss of signal power with distance, and by **interference**, energy from other sources that adds to the noise at the receiver. Attenuation is quoted in decibels per kilometer, because each kilometer removes the same fraction of the power entering it.

Both effects lower the signal-to-noise ratio, and together with the bandwidth that ratio bounds the data rate through the [[#Shannon capacity|Shannon capacity]].

## Wires

### Twisted pair

Twisted pair consists of two insulated copper wires twisted around each other. The signal is the voltage difference between them. Each twist swaps the wires' positions, so an external field induces nearly equal voltages in both, and the difference cancels them. The twisting also reduces radiation and crosstalk into neighboring pairs. Telephone lines, DSL and Ethernet LANs run over twisted pair.

Copper loss grows with length and frequency, so a longer pair has less usable bandwidth. Ethernet over twisted pair is specified to 100 m, which at 10 Gb/s requires Category 6A cable, rated to 500 MHz ([CommScope](https://commscope.com/insights/the-enterprise-source/cat6a-the-fact-file)).

### Coaxial cable

Coaxial cable consists of a copper core surrounded by insulation, a braided metal shield and an outer plastic jacket. The shield keeps the signal's field in and external fields out. Coax therefore carries higher frequencies over longer runs than twisted pair, at higher cost and with much less flexibility. Cable TV and cable Internet run over it.

### Fiber

Optical fiber consists of a thin glass core inside a glass cladding with a lower refractive index. Light that meets the boundary at a shallow angle is totally internally reflected and stays in the core. Glass is a dielectric, so fiber is immune to electromagnetic interference, though its transceivers and installation cost more than copper. The Internet backbone and most long-distance links run on fiber.

In **multi-mode** fiber the core is 50 or 62.5 µm wide, and light travels along many paths (modes) of different lengths. A pulse arrives spread out in time (modal dispersion), which limits 10 Gb/s links to a few hundred meters.

**Single-mode** fiber has a core of about 9 µm that admits one path. Attenuation then sets the reach, at about 0.25 dB/km at 1550 nm ([FOA](https://thefoa.org/tech/ref/OSP/fiber.html)). An 80 km single-mode span loses 20 dB and delivers 1% of the launched power.

## Wireless

A wireless sender radiates its signal through a region of space. Every receiver in range picks up every sender on the same frequency, so nearby transmissions **interfere**. Senders must coordinate their use of time and frequency (see [[systems/networks/2-direct-links/wireless|wireless links]]).

WiFi uses the 2.4 GHz ISM band and bands near 5 and 6 GHz. This spectrum is unlicensed, free to use and therefore crowded. A running microwave oven, at about 2.45 GHz, can interfere with 2.4 GHz WiFi.

Signals also reach the receiver along several paths of different lengths (**multipath**), and the copies add or cancel. Walls and obstacles absorb signal power, more so at higher frequencies, which is one reason millimeter-wave 5G has poor indoor coverage.

## Nyquist limit

The **bandwidth** $B$ of a channel is the width in hertz of the range of frequencies it carries. It is a different quantity from the channel's data rate.

A channel of bandwidth $B$ carries at most $2B$ independent symbols per second. A signal whose highest frequency is $B$ has $2B$ peaks and troughs per second, and each can carry one symbol. With $V$ distinguishable signal levels each symbol carries $\log_2 V$ bits, so without noise the maximum data rate is $2B \log_2 V$ bits/s.

## Shannon capacity

Noise limits how many signal levels the receiver can tell apart. That number depends on the ratio of the received signal power $S$ to the noise power $N$, interference included. The ratio is usually quoted in decibels:

$$
SNR_{dB} = 10 \log_{10} \left( \frac{S}{N} \right)
$$

The capacity $C$ of a channel with bandwidth $B$ and additive white Gaussian noise is the highest rate at which data can be sent with arbitrarily small error probability:

$$
C = B \log_2 \left( 1 + \frac{S}{N} \right)
$$

The derivation is in [Shannon's 1948 paper](https://people.math.harvard.edu/~ctm/home/text/others/shannon/entropy/entropy.pdf), and [[systems/networks/0-foundation/information-theory|information theory]] gives the intuition. At a fixed SNR, capacity grows linearly in bandwidth and only logarithmically in SNR. A wider band admits more white noise, though, so at fixed signal power capacity approaches a finite limit as $B$ grows.

### Worked example: a telephone line

The telephone network passes roughly 300 to 3400 Hz of a voice call. Take $B = 3\text{ kHz}$ and an SNR of 30 dB, which is $S/N = 1000$:

$$
C = 3000 \log_2 (1 + 1000) \approx 29.9 \text{ kbit/s}
$$

Setting $2B \log_2 V = C$ gives $V = \sqrt{1 + S/N} \approx 32$ usable levels. Dial-up modems with an analog line at both ends peaked at 33.6 kbit/s (V.34), since real lines are slightly wider than 3 kHz. The 56 kbit/s of V.90 is downstream only and requires the provider's end to connect digitally to the telephone network.

DSL uses the same copper pair without the voice filter. ADSL uses frequencies up to about 1.1 MHz in narrow subchannels, and loads each with as many bits as its measured SNR supports ([UBC lecture notes](https://people.ece.ubc.ca/edc/4550.fall2017/lec5.pdf)). Attenuation grows with length and frequency. On a long loop the upper subchannels fall into the noise, and DSL rates drop with distance from the exchange.

## Related notes

- [[systems/networks/0-foundation/2-physical-layer|the physical layer]]
- [[systems/networks/1-physical/coding-and-modulation|coding and modulation]]
- [[systems/networks/0-foundation/information-theory|information theory]]
