---
title: Resistance
aliases:
  - signal-conditioning/lecture-notes/lecture-3
category: Signal Conditioning
tags:
  - resistance
  - resistivity
  - ohm's law
  - power
  - series resistors
  - parallel resistors
date: 2024-01-08
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Lecture 3 of the signal conditioning course, on resistance and resistivity, Ohm's law, power dissipation, and the combination of resistance, voltage and current in series and parallel circuits, with a worked parallel example.
sources:
  - title: Signal conditioning course, lecture 3
    type: lecture
---

The resistance of a circuit element is the ratio of the voltage across it to the current through it, $R = V/I$, measured in Ohms ($\Omega$); one Ohm is one volt per amp. A larger resistance means a smaller current for the same applied voltage. Lecture 3 of the signal conditioning course defines resistance and Ohm's law, relates resistance to power dissipation, and derives the total resistance, voltage and current of resistors connected in series and in parallel.

## Resistance

The resistance of a uniform conductor is set by its material and its shape:

$$R = \frac{\rho L}{A}$$

where $L$ is the length, $A$ the cross-sectional area, and $\rho$ the resistivity, an intrinsic property of the material measured in $\Omega \cdot \text{m}$. A longer conductor has more resistance and a thicker one has less. Copper has $\rho = 1.68 \times 10^{-8}\ \Omega \cdot \text{m}$ at 20 °C, so 10 m of 22 AWG copper wire (diameter 0.644 mm, area 0.326 mm²) has

$$R = \frac{1.68 \times 10^{-8}\ \Omega \cdot \text{m} \times 10\ \text{m}}{0.326 \times 10^{-6}\ \text{m}^2} \approx 0.52\ \Omega$$

Resistivity also depends on temperature. For copper it rises by about 0.39% per °C, so the same wire at 70 °C has roughly 20% more resistance. Resistance temperature detectors (RTDs) use this dependence to measure temperature.

### Ohm's law

$$V = IR$$

Ohm's law states that $R$ is a constant: the current through the element is proportional to the voltage across it. It is an empirical relationship, not a law of nature. Resistors and metals at a fixed temperature obey it and are called ohmic. A diode does not: its current-voltage curve is not a straight line and it conducts in only one direction. For a nonohmic element $V/I$ still gives a resistance at each operating point, but that value changes with the voltage.

## Power

Power is the rate at which energy is transferred, measured in Joules per second, i.e. Watts (W). Moving a charge $Q$ through a voltage $V$ takes energy $QV$ ([[hardware/signal-conditioning/lecture-notes/lecture-2|lecture 2]]), and the current $I$ is the charge moved per second, so a resistor dissipates $P = IV$ as heat. Substituting Ohm's law gives two more forms:

$$P = IV = I^2R = V^2/R$$

Which form shows the dependence on $R$ depends on what the circuit holds fixed. At a fixed current, power grows in proportion to $R$. At a fixed voltage, power falls as $1/R$, because a larger resistance passes less current. A 1 k$\Omega$ resistor across 5 V dissipates $5^2/1000 = 25$ mW.

## Resistors in series and parallel

### Series

Resistors in series are connected end to end, so the circuit has a single path through them. The current through each resistor is the same, because charge is conserved and a series path has no branch through which it could leave.

The voltages across the resistors can differ, and they add up to the total voltage across the chain (Kirchhoff's voltage law, [[hardware/signal-conditioning/lecture-notes/lecture-4|lecture 4]]). With Ohm's law applied to each resistor,

$$V_t = V_1 + V_2 + \ldots + V_n = IR_1 + IR_2 + \ldots + IR_n = I(R_1 + R_2 + \ldots + R_n)$$

Dividing by $I$ gives the total resistance, the sum of the individual resistances:

$$R_t = R_1 + R_2 + \ldots + R_n$$

The total is always larger than the largest individual resistance.

### Parallel

Resistors in parallel are connected so that both ends of each resistor attach to the same two nodes. The voltage across each resistor is the same, because voltage is the potential difference between two points and every resistor shares the same two points. When the resistors are connected directly across a source, that voltage is the source voltage.

The currents through the resistors can differ, and they add up to the total current entering the shared node, by conservation of charge (Kirchhoff's current law). With Ohm's law applied to each resistor,

$$I_t = I_1 + I_2 + \ldots + I_n = \frac{V}{R_1} + \frac{V}{R_2} + \ldots + \frac{V}{R_n} = V\left(\frac{1}{R_1} + \frac{1}{R_2} + \ldots + \frac{1}{R_n}\right)$$

Dividing $V$ by $I_t$ gives the total resistance, the reciprocal of the sum of the reciprocals:

$$R_t = \frac{1}{\frac{1}{R_1} + \frac{1}{R_2} + \ldots + \frac{1}{R_n}}$$

The reciprocal $G = 1/R$ is the conductance, measured in siemens (S). Conductances in parallel add, as resistances in series do.

**Worked example.** A 12 V source drives a 100 $\Omega$ and a 300 $\Omega$ resistor in parallel. The combined resistance is $1/(1/100 + 1/300) = 75\ \Omega$, so the source supplies $12/75 = 160$ mA. Each resistor sees the full 12 V, so the 100 $\Omega$ branch carries $12/100 = 120$ mA and the 300 $\Omega$ branch carries $12/300 = 40$ mA, which sum to 160 mA. The current divides in inverse proportion to resistance, and so does the power: 1.44 W in the 100 $\Omega$ resistor and 0.48 W in the 300 $\Omega$ resistor, which together equal the $12 \times 0.16 = 1.92$ W delivered by the source.

> [!tip] Parallel shortcuts
> For two resistors the reciprocal formula reduces to $R_t = \frac{R_1 R_2}{R_1 + R_2}$, and $n$ equal resistors $R$ in parallel give $R/n$. In both cases the combined resistance is smaller than the smallest branch resistance, since each added branch provides another path for current. For two branches, the current in one is the total times the other branch resistance over the sum: $I_1 = I_t \frac{R_2}{R_1 + R_2}$.

## Related

- [[hardware/signal-conditioning/lecture-notes/lecture-2|Electricity]]
- [[hardware/signal-conditioning/lecture-notes/lecture-4|Power Dissipation in a Resistor]]
- [[hardware/signal-conditioning/lecture-notes/lecture-5|Thevenin's Theorem]]
