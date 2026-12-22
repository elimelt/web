---
title: Electric Circuit Analysis
aliases:
  - cheatsheets/circuits/electricity
category: Reference
tags:
  - circuits
  - ohms-law
  - kirchhoffs-laws
  - impedance
  - power
date: 2024-03-11
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
sources:
  - title: BIPM, SI base unit ampere
    url: https://bipm.org/en/si-base-units/ampere
    type: reference
  - title: MIT 6.002, lumped matter discipline
    url: https://ocw.mit.edu/courses/6-002-circuits-and-electronics-spring-2007/
    type: lecture
  - title: LibreTexts, circuit sign conventions
    url: https://eng.libretexts.org/Workbench/Introduction_to_Circuit_Analysis/01:_Basic_Concepts_and_Quantitites/1.09:_Sign_conventions
    type: book
description: Voltage, current and resistance, Ohm's and Kirchhoff's laws, power and its sign convention, and impedance and phasors for AC circuits, with two worked examples.
---

Ohm's law relates the voltage across a resistor to the current through it, and Kirchhoff's laws constrain how currents meet at a node and how voltages add around a loop. Component-specific equations are in [[reference/cheatsheets/circuits/components|Electronic Components]].

## Flow of Electricity

Electric current is the flow of charge. In metal wires the charge carriers are electrons. Engineers use **conventional current**, which treats current as positive charge flowing from high potential to low potential. Electrons carry negative charge and drift the other way, from low potential to high.

**Potential** is the energy per unit charge at a point, measured relative to some reference point. It is measured in volts (1 V = 1 J/C). The potential difference between two points is the **voltage** between them. Voltage is the driving force behind the flow of electricity.

As a rough analogy, voltage corresponds to the height of a ball on a track, and a positive charge at a higher voltage has farther to fall.

**Current** is the rate of the flow itself, the charge passing a point per unit time, measured in amperes (1 A = 1 C/s). In the analogy, voltage plays the part of gravity and current the part of throughput.

**Resistance** is the opposition to the flow of electricity, measured in ohms ($\Omega$). Anything across which the voltage drops when current flows acts as a resistance, much as a hill or friction slows a rolling ball.

## Short Circuit

A short circuit is any path with negligible resistance, or ideally zero resistance. Connecting two points in a circuit with a wire is called "shorting" them together. Across a battery, an ideal short would draw unlimited current. In practice the current is limited only by the internal resistance of the source and the wire, and it is often enough to overheat both.

Shorting two points that are supposed to sit at the same voltage does no harm.

## Open Circuit

An open circuit is a non-conducting path, ideally of infinite resistance. No current can flow through it, as through a gap between two wires.

A simple switch is a gap in the wire that closes when the switch is flipped, so in the off position it is an open circuit.

## Ohm's Law

$$
V = IR
$$

Where $V$ is voltage, $I$ is current, and $R$ is resistance. The voltage drop *across* a resistor is the product of its resistance and the current flowing through it. The law holds for resistors and other **ohmic** elements whose resistance does not depend on the current; a diode, for example, does not obey it.

## Power

$$
P = IV
$$

$$
P = I^2R
$$

$$
P = \frac{V^2}{R}
$$

Power is the rate at which energy is transferred. It is measured in watts (1 W = 1 J/s), and is the product of voltage and current. Substituting Ohm's law gives the other two forms, which apply only to resistors.

A component absorbs power (a sink) when current enters its $+$ terminal, flowing from high to low potential through it, like a resistor or a battery being charged. It delivers power (a source) when current leaves its $+$ terminal. The **passive sign convention** measures current into the $+$ terminal and writes $P = VI$, so absorbed power is positive and delivered power negative. Summed over every component in a circuit, the powers come to zero.

## Kirchhoff's Laws

### Kirchhoff's Current Law (KCL)

The sum of currents entering a node equals the sum of currents leaving it. KCL expresses conservation of charge, since charge cannot vanish at a node or, in the lumped circuit model, pile up there.

### Kirchhoff's Voltage Law (KVL)

The sum of voltages around a loop is equal to zero. This follows from conservation of energy: a charge carried around a closed loop returns to the potential it started at. Strictly, it needs no changing magnetic flux through the loop, which the lumped circuit model assumes.

To apply KVL, start from **ground**, the reference node defined to be at 0 V, and add up voltages until you are back at ground. Every ground symbol on a schematic is the same node, so ending at a different one still closes the loop.

## Series vs. Parallel

### Series

Components in series are connected end to end, so the current flowing out of one flows into the next. Voltage drops accumulate across each component, and the current is the same through each component. Series resistances add: $R_{eq} = R_1 + R_2 + \cdots$.

```plaintext
+---O---O---O---+
```

### Parallel

Components in parallel are connected side by side between the same two nodes. The current splits between the branches, and the voltage across each branch is the same. Parallel conductances add: $1/R_{eq} = 1/R_1 + 1/R_2 + \cdots$, so $R_{eq}$ is smaller than the smallest branch.

```plaintext
   +---O---+
   |       |
---+       +---
   |       |
   +---O---+
```

## Worked Example

A 9 V battery drives a 1 kΩ and a 2 kΩ resistor in series.

- Series resistances add to 3 kΩ, so $I = 9\text{ V} / 3\text{ k}\Omega = 3\text{ mA}$.
- The drops $IR$ are $3\text{ V}$ and $6\text{ V}$, and KVL checks out: $9 - 3 - 6 = 0$.
- The resistors absorb $I^2R = 9\text{ mW}$ and $18\text{ mW}$. Current leaves the battery's $+$ terminal, so it delivers $9\text{ V} \times 3\text{ mA} = 27\text{ mW}$.

## Impedance

Impedance ($Z$) is measured in ohms ($\Omega$), and generalizes resistance to AC circuits. It is a complex number: its magnitude is the ratio of voltage amplitude to current amplitude, and its angle is the phase shift between the voltage and current. For a sinusoid at angular frequency $\omega$ (in rad/s):

$$
Z_R = R, \quad Z_L = j\omega L, \quad Z_C = \frac{1}{j\omega C}
$$

where $j = \sqrt{-1}$ (engineers reserve $i$ for current). Ohm's law becomes $V = IZ$, and impedances combine in series and parallel the same way resistances do.

Transforming sinusoidal AC signals into phasors turns the circuit's differential equations into algebra. A phasor represents a sinusoid at frequency $\omega$ as a complex number carrying its magnitude and phase. In a linear circuit driven at $\omega$, every signal oscillates at the drive frequency, so only magnitudes and phases change.

Euler's formula ties the two views together:

$$
e^{j\theta} = \cos(\theta) + j\sin(\theta)
$$

The sinusoid $V(t) = V_m \cos(\omega t + \phi)$ is the real part of $V_m e^{j\phi} e^{j\omega t}$, so it has the phasor representation

$$
V = V_m e^{j\phi} = V_m \angle \phi
$$

For example, put a 1 kΩ resistor in series with a 1 µF capacitor and drive them with $1\angle 0^\circ$ V at $\omega = 1000$ rad/s. Then $Z_C = 1/(j\omega C) = -j\,1\text{ k}\Omega$, so $Z = (1 - j)\text{ k}\Omega = 1.414\angle{-45^\circ}\text{ k}\Omega$. The current is $I = V/Z = 0.707\angle 45^\circ$ mA, so the current leads the voltage by 45°.

## Related

- [[hardware/signal-conditioning/lecture-notes/lecture-3|Resistance]]
- [[reference/cheatsheets/circuits/components|Electronic Components]]
