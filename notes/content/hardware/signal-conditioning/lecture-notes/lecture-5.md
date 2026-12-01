---
title: Thevenin's Theorem
aliases:
  - signal-conditioning/lecture-notes/lecture-5
category: Signal Conditioning
tags:
  - thevenin's theorem
  - norton's theorem
  - equivalent circuit
  - resistor
  - voltage source
  - current source
  - kirchhoff's laws
date: 2024-01-17
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Lecture 5 of the signal conditioning course, on the reduction of a linear two-terminal circuit to a Thevenin equivalent (voltage source plus series resistor) or a Norton equivalent (current source plus parallel resistor), the relation between the two, and a worked loaded-divider example.
sources:
  - title: Signal conditioning course, lecture 5
    type: lecture
  - title: "MIT 6.071J, Dependent sources and Thevenin equivalents (Spring 2006)"
    url: https://ocw.mit.edu/courses/6-071j-introduction-to-electronics-signals-and-measurement-spring-2006/6368191df1e351ef3d3677ee0312fefc_06_dep_source1.pdf
    type: lecture
  - title: "MIT 6.200, Thevenin Equivalents Three Ways"
    url: https://circuits.mit.edu/F25/psets/02/tutorial_thev
    type: tutorial
---

Thevenin's and Norton's theorems state that any linear two-terminal circuit is equivalent, at its terminals, to a single source and a single resistor: a voltage source in series with a resistor (Thevenin) or a current source in parallel with a resistor (Norton). "Equivalent" means that any load connected to the terminals sees the same voltage and draws the same current as it would from the original circuit. Lecture 5 of the signal conditioning course gives the procedure for computing each equivalent.

A circuit of resistors and sources has a straight-line current-voltage relation at its terminals. Two points fix that line: the open-circuit voltage and the short-circuit current. Their ratio is the equivalent resistance. With capacitors and inductors in sinusoidal steady state, the same statements hold with resistances replaced by impedances.

## Thevenin's theorem

A two-terminal circuit of resistors and sources can be replaced by a voltage source $V_{th}$ in series with a resistor $R_{th}$. To find the equivalent between terminals A and B:

1. Find $V_{th}$, the open-circuit voltage from A to B, using KCL and KVL.
2. Find $R_{th}$, the resistance between A and B with every *independent* source set to zero: voltage sources become short circuits and current sources become open circuits.

A dependent source (one controlled by a voltage or current elsewhere in the circuit, as in a transistor model) is not zeroed in step 2. $R_{th}$ is then the ratio of a test voltage applied at the terminals to the current it drives, or $V_{oc}/I_{sc}$ from [the relation below](#the-two-equivalents-describe-the-same-circuit).

## Norton's theorem

The same circuit can instead be replaced by a current source $I_{no}$ in parallel with a resistor $R_{no}$.

1. Find $I_{no}$, the short-circuit current from A to B, using KCL and KVL.
2. Find $R_{no}$, the shunt (parallel with the source) resistance between A and B, by the same procedure as for $R_{th}$.

## The two equivalents describe the same circuit

Both procedures compute the same resistance, so $R_{no} = R_{th}$. Shorting the terminals of the Thevenin equivalent drives a current $V_{th}/R_{th}$, which must equal $I_{no}$:

$$V_{th} = I_{no} R_{th}, \qquad R_{th} = \frac{V_{oc}}{I_{sc}}$$

Converting between the two forms is called a source transformation. It is undefined at two extremes: an ideal voltage source ($R_{th} = 0$) has no Norton equivalent, and an ideal current source (infinite $R_{no}$) has no Thevenin equivalent.

## Worked example: a loaded divider

A 12 V source drives $R_1 = 4\,\text{k}\Omega$ in series with $R_2 = 12\,\text{k}\Omega$, and the output is taken across $R_2$ into a load $R_L = 6\,\text{k}\Omega$.

```txt
        R_1 = 4k                A
  +----/\/\/\----+--------+---o
  |              |        |
 12 V        R_2 = 12k  R_L = 6k
  |              |        |
  +--------------+--------+---o
                            B
```

With the load removed, the open-circuit voltage is the unloaded divider output from [[hardware/signal-conditioning/lecture-notes/lecture-4|lecture 4]]:

$$V_{th} = 12 \cdot \frac{12}{4 + 12} = 9\,\text{V}$$

Shorting the 12 V source puts $R_1$ in parallel with $R_2$ as seen from A and B:

$$R_{th} = R_1 \parallel R_2 = \frac{4 \cdot 12}{4 + 12} = 3\,\text{k}\Omega$$

The Norton current is $I_{no} = 9\,\text{V} / 3\,\text{k}\Omega = 3\,\text{mA}$. Shorting A and B directly gives the same value, $12\,\text{V}/4\,\text{k}\Omega$ through $R_1$.

The load now forms a divider with $R_{th}$:

$$V_L = V_{th} \cdot \frac{R_L}{R_{th} + R_L} = 9 \cdot \frac{6}{3 + 6} = 6\,\text{V}$$

Solving the original circuit agrees: $R_2 \parallel R_L = 4\,\text{k}\Omega$ and $12 \cdot 4/(4 + 4) = 6\,\text{V}$. Once $V_{th}$ and $R_{th}$ are known, each new load needs only the last line. The same line quantifies loading in a measurement chain. A sensor with output resistance $R_{th}$ feeding an amplifier with input resistance $R_L$ delivers the fraction $R_L/(R_{th} + R_L)$ of its open-circuit voltage, so $R_L = 10\,R_{th}$ loses 9% and $R_L = 1000\,R_{th}$ loses 0.1%.

## Related

- [[hardware/signal-conditioning/lecture-notes/lecture-3|Resistance]]
- [[hardware/signal-conditioning/lecture-notes/lecture-4|Power Dissipation in a Resistor]]
- [[hardware/signal-conditioning/lecture-notes/lecture-6|Capacitors]]
- [[reference/cheatsheets/circuits/electricity|Electric Circuit Analysis]]
