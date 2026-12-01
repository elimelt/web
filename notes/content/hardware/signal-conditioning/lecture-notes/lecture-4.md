---
title: Power Dissipation In a Resistor
aliases:
  - signal-conditioning/lecture-notes/lecture-4
category: Signal Conditioning
tags:
  - power dissipation
  - resistor
  - kirchhoff's laws
  - voltage source
  - current source
date: 2024-01-10
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Lecture 4 of the signal conditioning course, on power dissipation, Kirchhoff's laws and ideal sources, with a worked voltage divider example and a resistor model of iPhone standby draw.
sources:
  - title: Signal conditioning course, lecture 4
    type: lecture
  - title: MIT 6.002 Circuits and Electronics, lecture 2
    url: https://ocw.mit.edu/courses/6-002-circuits-and-electronics-spring-2007/c7c33e6a7c168cda50ff54f99c45e041_6_0022007L02.pdf
    type: lecture
  - title: Analog Devices, negative input resistance of switch-mode supplies (RAQ 211)
    url: https://www.analog.com/en/resources/analog-dialogue/raqs/raq-issue-211.html
    type: article
---

A resistor with voltage $V$ across it and current $I$ through it absorbs power $P = VI$ and converts all of it to heat. Lecture 4 of the signal conditioning course gives the resistor forms of this power, Kirchhoff's voltage and current laws, and ideal voltage and current sources. It applies them to a two-resistor voltage divider and models the iPhone standby draw from [[hardware/signal-conditioning/lecture-notes/lecture-2|lecture 2]] as a single resistor.

## Power dissipation

Substituting [[hardware/signal-conditioning/lecture-notes/lecture-3|Ohm's law]] $V = IR$ into $P = VI$ gives three equivalent forms:

$$P = VI = I^2R = V^2/R$$

$I^2R$ is convenient when the current is known, as in a series circuit, and $V^2/R$ when the voltage is known, as in a parallel one. Both are non-negative, so a resistor only absorbs power, while a source can supply it.

## Kirchhoff's laws

**Voltage (KVL)**: The voltages along any closed path around a circuit sum to zero.

**Current (KCL)**: The current arriving at any node equals the current leaving that node.

KCL holds because charge does not accumulate at a node, and KVL because the voltage between two points does not depend on the path taken between them. Both assume a lumped circuit, one small enough that signals cross it much faster than they change ([MIT 6.002, lecture 2](https://ocw.mit.edu/courses/6-002-circuits-and-electronics-spring-2007/c7c33e6a7c168cda50ff54f99c45e041_6_0022007L02.pdf)).

## Worked example

A 120 V source drives two resistors in series:

```txt
        R1 = 1 Ohm
   +----/\/\/\----+
   |              |
  (+)             |
  120 V           |
  (-)             |
   |              |
   +----/\/\/\----+
        R2 = 10 Ohm
```

The circuit is a single loop, so by KCL the same current $I$ flows through every element. KVL around the loop, with Ohm's law for each resistor, gives

$$120\,\text{V} = IR_1 + IR_2 \quad\Rightarrow\quad I = \frac{120}{1 + 10} = 10.9\,\text{A}$$

Each resistor takes a share of the source voltage proportional to its resistance, which for $R_2$ is the voltage divider formula:

$$V_2 = V \cdot \frac{R_2}{R_1 + R_2} = 120 \cdot \frac{10}{11} = 109.1\,\text{V}$$

$$V_1 = 120 - V_2 = 10.9\,\text{V}$$

Since the current is known, the power in each resistor follows from $I^2R$:

$$P_1 = I^2 R_1 = 10.9^2 \times 1 = 119\,\text{W}$$

$$P_2 = I^2 R_2 = 10.9^2 \times 10 = 1190\,\text{W}$$

The source supplies $VI = 120 \times 10.9 = 1309\,\text{W}$, which equals $P_1 + P_2$. At 1190 W, $R_2$ dissipates about as much as an electric space heater, and a physical resistor there would need that power rating.

> [!warning] The divider formula assumes no load
> $V_2 = V \cdot \frac{R_2}{R_1 + R_2}$ holds only while nothing draws current from the node between $R_1$ and $R_2$. A load attached there is in parallel with $R_2$, which lowers the effective resistance and therefore the output voltage. Recompute with $R_2$ replaced by $R_2 \parallel R_{load}$. A 10 $\Omega$ load, for example, makes the lower resistance 5 $\Omega$ and drops the output from 109.1 V to $120 \cdot 5/6 = 100$ V.

## Ideal sources

An ideal voltage source holds a constant voltage across its terminals regardless of the current drawn. A real source, such as a battery, has internal resistance, so its terminal voltage falls as the load current rises; [[hardware/signal-conditioning/lecture-notes/lecture-5|Thevenin's theorem]] models it as an ideal source in series with that resistance.

An ideal current source delivers a constant current regardless of the load. The voltage across it is set by the load: driving current $I$ into a resistance $R$ produces $V = IR$.

## Modeling the iPhone as a resistor

The estimate in [[hardware/signal-conditioning/lecture-notes/lecture-2|lecture 2]] gives a standby draw of 7.55 mA from the iPhone's 3.8 V lithium battery. The phone's power consumption can be modeled as a single resistor across the battery.

```txt
       battery
   +----| |----+
   |  +     -  |
   |    3.8 V  |
   |           |
   +---/\/\/---+
     R (phone)
```

The equivalent resistance and the power it dissipates are

$$R = \frac{V}{I} = \frac{3.8\,\text{V}}{7.55\,\text{mA}} \approx 503\,\Omega$$

$$P = \frac{V^2}{R} = \frac{3.8^2}{503} = 28.7\,\text{mW}$$

which matches the 28.7 mW that lecture 2 computed as $VI$.

The resistor is an equivalent at one operating point. A lithium cell's voltage falls as it discharges, and 3.8 V is its nominal value. The phone's switching regulators hold their outputs fixed, so the phone draws roughly constant power and its current rises as the battery voltage falls, where a fixed resistor would draw less. The regulator input has a negative incremental resistance ([Analog Devices, RAQ 211](https://www.analog.com/en/resources/analog-dialogue/raqs/raq-issue-211.html)), so the 503 $\Omega$ model holds only near 3.8 V.

## Related

- [[hardware/signal-conditioning/lecture-notes/lecture-3|Resistance]]
- [[hardware/signal-conditioning/lecture-notes/lecture-5|Thevenin's Theorem]]
- [[reference/cheatsheets/circuits/electricity|Electric Circuit Analysis]]
- [[reference/cheatsheets/circuits/components|Electronic Components]]
