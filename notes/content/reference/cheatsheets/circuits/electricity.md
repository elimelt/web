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
updated: 2026-12-01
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
description: Basics of circuit analysis, covering voltage, current, resistance, Ohm's law, Kirchhoff's laws, power, impedance, and phasors.
---

The basics I keep coming back to when analyzing circuits. Component-specific equations live in [[reference/cheatsheets/circuits/components|Electronic Components]].

## Flow of Electricity

Electric current is the flow of charge. In metal wires the charge carriers are electrons. Engineers use **conventional current**, which treats current as positive charge flowing from high potential to low potential. Electrons carry negative charge and drift the other way, from low potential to high.

**Potential** is the energy per unit charge at a point, measured relative to some reference point. It is measured in volts (1 V = 1 J/C). The potential difference between two points is the **voltage** between them. Voltage is the driving force behind the flow of electricity.

It helps to think of voltage like the height of a ball on a track. A higher voltage means a positive charge has a longer way to fall. The model only takes you so far.

If voltage is the driving factor behind the flow (like gravity), then **current** is the magnitude of the flow itself (like throughput). It's measured in amperes, the charge passing a point per unit time (1 A = 1 C/s).

**Resistance** is the opposition to the flow of electricity. It's measured in ohms ($\Omega$). Anything that drops the voltage when current flows through it acts like resistance, the way a hill or friction acts on a rolling ball.

## Short Circuit

A short circuit is any path with negligible resistance, or ideally zero resistance. Connecting two points in a circuit with a wire is called "shorting" them together. Doing this across a battery is bad: ideally the current would be unlimited, and in practice it is limited only by the internal resistance of the source and the wire, which is often enough to overheat both.

Shorting two points together is fine on its own. They just need to be points that are supposed to sit at the same voltage.

## Open Circuit

Open circuits are the opposite of short circuits. They're non-conducting paths, or ideally infinite resistance. No current can flow through an open circuit, and it acts like a gap between two wires.

A simple switch is an open circuit in the off position, and is literally as simple as a gap in the wire that closes when the switch is flipped.

## Ohm's Law

$$
V = IR
$$

Where $V$ is voltage, $I$ is current, and $R$ is resistance. The voltage we lose *across* a resistor is the product of its resistance and the current flowing through it. It holds for resistors and other **ohmic** elements whose resistance doesn't depend on the current; a diode, for example, doesn't obey it.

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

Power is the rate at which energy is transferred. It's measured in watts (1 W = 1 J/s), and is the product of voltage and current. Substituting Ohm's law gives the other two forms, which apply only to resistors.

A component absorbs power (a sink) when current enters its $+$ terminal, flowing from high to low potential through it, like a resistor or a battery being charged. It delivers power (a source) when current leaves its $+$ terminal. The **passive sign convention** measures current into the $+$ terminal and writes $P = VI$, so absorbed power is positive and delivered power negative. Summed over every component in a circuit, the powers come to zero.

## Kirchhoff's Laws

### Kirchhoff's Current Law (KCL)

The sum of currents entering a node is equal to the sum of currents leaving a node. Current has to go somewhere. Charge can't vanish or, in the lumped circuit model, pile up at a node, so KCL is conservation of charge.

### Kirchhoff's Voltage Law (KVL)

The sum of voltages around a loop is equal to zero. This follows from conservation of energy: a charge carried around a closed loop returns to the potential it started at. Strictly, it needs no changing magnetic flux through the loop, which the lumped circuit model assumes.

It's easiest to start from **ground**, the reference node defined to be at 0 V, and add up voltages until you are back at ground. Every ground symbol on a schematic is the same node, so ending at a different one still closes the loop.

## Series vs. Parallel

### Series

Connected end to end, so that the current flowing out of one flows into the other. Voltage drops accumulate across each component, and the current is the same through each component. Series resistances add: $R_{eq} = R_1 + R_2 + \cdots$.

```plaintext
+---O---O---O---+
```

### Parallel

Connected side by side between the same two nodes. The current splits between the branches, and the voltage across each branch is the same. Parallel conductances add: $1/R_{eq} = 1/R_1 + 1/R_2 + \cdots$, so $R_{eq}$ is smaller than the smallest branch.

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
