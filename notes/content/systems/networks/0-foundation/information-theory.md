---
title: Information Theory in Networks
aliases:
  - networks/0-foundation/information-theory
category: Networks
tags:
  - information-theory
  - nyquist-limit
  - shannon-capacity
  - bandwidth
  - noise
date: 2024-01-13
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: The Nyquist limit and Shannon capacity, the quantity each bounds, and the diminishing returns from added bandwidth when noise power scales with it.
sources:
  - title: A Mathematical Theory of Communication (Shannon, 1948)
    url: https://people.math.harvard.edu/~ctm/home/text/others/shannon/entropy/entropy.pdf
    type: paper
  - title: Elements of Information Theory, 2nd ed., ch. 9 (Cover and Thomas, 2006)
    url: https://onlinelibrary.wiley.com/doi/book/10.1002/047174882X
    type: book
  - title: UW CSE 461 Computer Networks
    url: https://courses.cs.washington.edu/courses/cse461/
    type: course
---

The Nyquist limit and the Shannon capacity are two classical upper bounds on the rate at which a channel can carry bits. The Nyquist limit bounds the symbol rate of a band-limited channel, and the Shannon capacity bounds the bit rate of a channel with noise. Every physical link is subject to both bounds.

> [!abstract] Two limits, two regimes
> Nyquist assumes a noiseless channel and bounds the *symbol rate*; bandwidth alone limits the number of signal changes per second the channel can carry. Shannon adds noise and bounds the *bit rate*; the signal-to-noise ratio limits the number of levels per symbol the receiver can distinguish.

## Key channel properties

- **Bandwidth** $B$ (Hz): the width of the band of frequencies the channel passes.
- **Signal power** $S$ (W): the power of the signal as it arrives at the receiver, after attenuation.
- **Noise power** $N$ (W): the power of everything else the receiver picks up in that band, such as thermal noise, interference and crosstalk.

The signal-to-noise ratio $S/N$ is a ratio of powers. It is usually quoted in decibels, $10 \log_{10}(S/N)$, so 30 dB means $S/N = 1000$. The formulas below use the plain ratio.

## Nyquist limit

A channel of bandwidth $B$ can carry at most $2B$ independent symbols per second. A signal with no frequency content beyond a band of width $B$ is fully determined by samples taken at rate $2B$ (the sampling theorem), so it has only $2B$ independent values per second; symbols sent faster overlap at the receiver and cannot be separated.

If each symbol can take one of $V$ distinguishable signal levels, each symbol carries $\log_2 V$ bits, so the maximum bit rate is

$$R = 2B \log_2 V \ \text{bits/sec}$$

Doubling $V$ adds one bit per symbol. The bound ignores noise: without noise, $V$ and therefore $R$ could grow without limit. In practice noise determines how large $V$ can be, which is the subject of Shannon's result.

## Shannon capacity

The **capacity** $C$ of a channel is the maximum rate at which it can carry information with arbitrarily low error probability. For a channel of bandwidth $B$ with additive white Gaussian noise and average received signal power $S$, [Shannon (1948, Theorem 17)](https://people.math.harvard.edu/~ctm/home/text/others/shannon/entropy/entropy.pdf) showed that

$$C = B \log_2\left(1 + \frac{S}{N}\right) \ \text{bits/sec}$$

Gaussian noise is the worst case for a given noise power (Theorem 18 of the same paper), so for other additive noise of the same power the capacity is at least this large.

Noise spreads each received level, so the receiver can only distinguish levels spaced further apart than the typical noise amplitude. Amplitude scales as the square root of power: the received signal spans an amplitude range proportional to $\sqrt{S + N}$, and noise blurs each level over a range proportional to $\sqrt{N}$, so about $\sqrt{1 + S/N}$ levels are distinguishable. Substituting $V = \sqrt{1 + S/N}$ into the Nyquist formula gives $2B \log_2 \sqrt{1 + S/N} = B \log_2(1 + S/N)$. This heuristic recovers the formula but not the theorem. Codes reach capacity by spreading each message over many symbols, so that the noise averages out, not by deciding each symbol separately.

Shannon's noisy-channel coding theorem establishes both directions. For any rate below $C$ there exist codes with arbitrarily low error rate, and no code communicates reliably at a rate above $C$.

### Example: a voice-band line

Take $B = 3000$ Hz, roughly the passband of an analog telephone line, and $S/N = 1000$ (30 dB). Then

$$C = 3000 \log_2(1001) \approx 29{,}900 \ \text{bits/sec}$$

Nyquist allows $2B = 6000$ symbols per second, so reaching $C$ requires $\log_2 V \approx 5$ bits per symbol, or $V \approx 32$ levels. This agrees with the estimate $\sqrt{1001} \approx 31.6$ above.

### Diminishing returns from bandwidth

Additional bandwidth does not in general yield proportionally more capacity. If the noise power $N$ stays fixed while $B$ grows, capacity grows linearly in $B$. For white noise, however, the noise power scales with the bandwidth used, $N = N_0 B$ for noise density $N_0$ (W/Hz), so

$$C = B \log_2\left(1 + \frac{S}{N_0 B}\right) \xrightarrow{B \to \infty} \frac{S}{N_0} \log_2 e \approx 1.44 \, \frac{S}{N_0}$$

With $S/N_0 = 10^4$ Hz, capacity is 3.46 kbit/s at $B = 1$ kHz, 10 kbit/s at 10 kHz and 13.75 kbit/s at 100 kHz, against a limit of 14.4 kbit/s. The hundredfold increase in bandwidth raises capacity about fourfold. When $S/N \gg 1$, capacity is roughly linear in $B$ and logarithmic in $S$ (bandwidth-limited). When $S/N \ll 1$, $\log_2(1 + x) \approx x \log_2 e$ makes capacity nearly independent of $B$ and linear in $S$ (power-limited), and only more signal power or less noise raises it.

## Related notes

- [[systems/networks/1-physical/media|media]]
- [[systems/networks/1-physical/coding-and-modulation|coding and modulation]]
- [[systems/networks/0-foundation/2-physical-layer|the physical layer]]
- [[systems/networks/0-foundation/3-performance|performance]]
