---
title: Electronic Components
aliases:
  - cheatsheets/circuits/components
category: Reference
tags:
  - transistors
  - op-amps
  - diodes
  - passive-components
  - amplifiers
date: 2024-03-11
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Governing equations and operating regions of sources, resistors, capacitors, inductors, diodes, BJTs, MOSFETs and op-amps.
sources:
  - title: Horowitz and Hill, The Art of Electronics, 3rd ed.
    type: book
---

A resistor, a capacitor and an inductor are each defined by one relation between voltage and current: $V = IR$, $I = C\,dV/dt$ and $V = L\,dI/dt$. Diodes and transistors follow different equations in each region of operation, and op-amp circuits are analyzed with idealized rules. The laws for combining components into circuits are in [[reference/cheatsheets/circuits/electricity|Electric Circuit Analysis]].

## DC Sources

Direct current sources provide a constant voltage or current. Batteries are a common example of a DC voltage source. Graphed over time, the voltage is a flat line.

Ideal voltage sources supply the required current to maintain a constant voltage, and ideal current sources supply the required voltage to maintain a constant current. A real source also has internal resistance (its [[hardware/signal-conditioning/lecture-notes/lecture-5|Thevenin equivalent]]), so its voltage sags under load.

## AC Sources

Alternating current sources provide an oscillating voltage or current over time. The signal oscillates between two peak values, and the distance between them is the **peak-to-peak** voltage ($V_{pp}$) or current ($I_{pp}$). The frequency of oscillation ($f$) is the number of oscillations per second, measured in hertz (Hz), and the angular frequency $\omega$ expresses it in radians per second. The average value, or midpoint between the two peaks, is the **DC offset** ($V_{dc}$). The phase shift ($\phi$) offsets the waveform in time relative to a reference.

$$
V(t) = \frac{V_{pp}}{2} \sin(\omega t + \phi) + V_{dc}
$$

$$
I(t) = \frac{I_{pp}}{2} \sin(\omega t + \phi) + I_{dc}
$$

$$
\omega = 2\pi f
$$

## Resistors

Resistors drop the voltage of a circuit branch as current flows through them. Their **resistance** is measured in ohms ($\Omega$), and can be thought of as a hill in the flow of electricity. The voltage drop across a resistor is the product of the current flowing through it and its resistance, $V = IR$ (Ohm's law).

### Resistors in Series

$$
R_{eq} = \sum_{i=1}^{n} R_i = R_1 + R_2 + \ldots + R_n
$$

### Resistors in Parallel

$$
\frac{1}{R_{eq}} = \sum_{i=1}^{n} \frac{1}{R_i} = \frac{1}{R_1} + \frac{1}{R_2} + \ldots + \frac{1}{R_n}
$$

For two resistors this is $R_1 R_2 / (R_1 + R_2)$, always less than the smaller one.

## Capacitors

Capacitors store energy in an electric field between two plates. Their **capacitance** ($C$) has units of farads (F), and their current is proportional to the rate of change of their voltage:

$$
I = C\frac{dV}{dt}
$$

A capacitor is therefore an open circuit at DC, and its voltage cannot jump. Charged through a resistor $R$, it approaches the source voltage with time constant $\tau = RC$, reaching 63% after one $\tau$ and 99% after $5\tau$. In AC circuits it is described by its impedance, which falls as frequency rises ([[hardware/signal-conditioning/lecture-notes/lecture-6|derivation]]):

$$
Z_C = \frac{1}{j\omega C} = \frac{-j}{\omega C}
$$

### Capacitors in Series

$$
\frac{1}{C_{eq}} = \sum_{i=1}^{n} \frac{1}{C_i} = \frac{1}{C_1} + \frac{1}{C_2} + \ldots + \frac{1}{C_n}
$$

### Capacitors in Parallel

$$
C_{eq} = \sum_{i=1}^{n} C_i = C_1 + C_2 + \ldots + C_n
$$

*Note: capacitors combine like resistors with series and parallel swapped.*

## Inductors

Inductors store energy in a magnetic field created by a current flowing through a coil of wire. Their **inductance** ($L$) has units of henrys (H). An inductor opposes changes in current by generating a voltage proportional to its rate of change:

$$
V = L\frac{dI}{dt}
$$

An inductor is therefore a short circuit at DC, and its current cannot jump. In AC circuits it is described by its impedance, which rises with frequency:

$$
Z_L = j\omega L
$$

### Inductors in Series

$$
L_{eq} = \sum_{i=1}^{n} L_i = L_1 + L_2 + \ldots + L_n
$$

### Inductors in Parallel

$$
\frac{1}{L_{eq}} = \sum_{i=1}^{n} \frac{1}{L_i} = \frac{1}{L_1} + \frac{1}{L_2} + \ldots + \frac{1}{L_n}
$$

*Note: inductors combine like resistors, provided the coils are not magnetically coupled.*

## Diodes

Diodes are one way valves for current, built from a p-n (positive-negative) junction of semiconductor material. Their current grows exponentially with forward voltage (the Shockley equation):

$$
I = I_S\left(e^{V/(nV_T)} - 1\right)
$$

Here $I_S$ is a tiny saturation current, $V_T = kT/q \approx 26$ mV at room temperature, and $n$ is between 1 and 2. With $n = 1$, every 60 mV of extra voltage multiplies the current by ten, so a silicon diode passes negligible current below about 0.5 V and stays near 0.6 to 0.7 V over the currents circuits typically use. Diodes are often used to **rectify** AC signals, removing the negative half of the signal and keeping the positive half. A diode operates in one of these regions:

1. **Forward Bias**: The anode is more positive than the cathode, and the diode conducts in the direction of the arrow on its symbol. The constant-voltage-drop model treats it as a voltage source of roughly $0.7$ V.
2. **Reverse Bias**: The voltage points the other way. Only the leakage current $I_S$ flows, so the diode is modeled as an open circuit.
3. **Breakdown**: Past a large enough reverse voltage the junction conducts heavily at a nearly fixed voltage. Zener diodes are built to operate here as voltage references.

## Bipolar Junction Transistors (BJTs)

BJTs let a small base current control a much larger collector current. Their terminals are the base, collector and emitter, and they come in NPN and PNP types.

### Terminals

| Terminal | Description |
|----------|-------------|
| Base     | The control terminal, which allows a small current to control a larger current. |
| Collector| Collects the charge carriers injected by the emitter. |
| Emitter  | Injects charge carriers through the base to the collector. |

$$
I_E = I_C + I_B = \beta I_B + I_B = (\beta + 1)I_B
$$

Here $\beta$ is the transistor's current gain in the active region. It is commonly around 100 but varies widely between parts, so check the datasheet.

### Regions of Operation

| Region | Condition (NPN) | Behavior |
|--------|-----------|----------|
| Cutoff | $V_{BE} \lesssim 0.5$ V | $I_C \approx 0$; open switch |
| Active | $V_{BE} \approx 0.7$ V, $V_{CE} \gtrsim 0.3$ V | $I_C = \beta I_B$; amplifier |
| Saturation | $V_{CE} \approx 0.2$ V | $I_C < \beta I_B$, set by the external circuit; closed switch |

For example, a 3.3 V pin drives the base through $1\text{ k}\Omega$, with a $100\ \Omega$ load from 5 V to the collector. $I_B = (3.3 - 0.7)/1\text{ k}\Omega = 2.6$ mA would allow 260 mA at $\beta = 100$, but the load passes at most $(5 - 0.2)/100 = 48$ mA, so the transistor saturates and 48 mA flows.

### NPN

Current flows into the collector, and out of the emitter. The base current controls the collector current once the base sits about 0.7 V above the emitter. The emitter arrow points outward, in the direction of current.

```plaintext
        C
        |
      |/
B ----|
      |\>
        |  | Ic
        E  v
```

### PNP

The polarities are reversed from NPN. Current flows into the emitter, and out of the collector. It conducts when current flows out of the base, with the base about 0.7 V below the emitter. The emitter arrow points inward.

```plaintext
        E
        |
      |</
B ----|
      |\
        |  | Ic
        C  v
```

## Metal Oxide Semiconductor Field Effect Transistors (MOSFETs)

A MOSFET's terminals are the gate, drain and source. It is voltage controlled: an oxide layer insulates the gate, so the gate draws no DC current. MOSFETs come in N-channel (NMOS) and P-channel (PMOS) types, and CMOS digital logic pairs the two. At a high level a MOSFET does the same job as a BJT, though the physics differs.

$$
I_D = k (V_{GS} - V_{th})^2
$$

Here $k = \tfrac{1}{2}\mu_n C_{ox} W/L$ is a constant set by the geometry and material, $V_{GS}$ is the voltage between the gate and source, and $V_{th}$ is the threshold voltage required to turn the MOSFET on. This square law holds for long-channel devices in the saturation region, $V_{DS} \ge V_{GS} - V_{th}$, where the drain current barely depends on $V_{DS}$. It is the amplifying region, the counterpart of the BJT active region despite the name. At smaller $V_{DS}$ (the triode region) the channel acts as a resistor, listed on switching datasheets as $R_{DS(on)}$.

### Terminals

| Terminal | Description |
|----------|-------------|
| Gate     | The control terminal, which allows a voltage to control the current between the drain and source. |
| Source | Supplies the charge carriers; $V_{GS}$ and $V_{th}$ are measured from it. |
| Drain  | Where the charge carriers leave the channel. |

### NMOS

When the gate is *high* relative to the source ($V_{GS} > V_{th} > 0$), the MOSFET is on and current flows from the drain to the source. Otherwise it is off.

### PMOS

The source usually sits at the positive supply. When the gate is *low*, below the source by more than $|V_{th}|$, the MOSFET is on and current flows from the source to the drain. Otherwise it is off.

PMOS are often drawn with a circle on the gate terminal to indicate that the gate voltage is inverted.

## Operational Amplifiers (Op-Amps)

Op-Amps are voltage amplifiers with 2 input pins and 1 output pin. They amplify the difference between the inputs, $V_{out} = A(V_+ - V_-)$, with an open-loop gain $A$ around $10^5$ to $10^6$. Negative feedback reduces it to a smaller, precise gain set by external resistors. Op-amps show up in filters, amplifiers, and comparators, and can also perform mathematical operations on signals like addition, integration, and differentiation.

### Rules (ideal negative feedback networks)

An ideal op-amp has an inverting input (-), a non-inverting input (+) and an output. Negative feedback means part of the output is fed back to the inverting input. While the output stays within its range, the circuit follows Horowitz and Hill's two "golden rules":

1. The output does whatever is needed to make the voltage difference between the two input terminals zero, so the two terminals act as if shorted together (*virtual short*).
2. No current flows into either of the inputs.

Without negative feedback, rule 1 fails: any input difference drives the output to a supply limit, which is how a comparator works.

### Inverting Amplifier

```plaintext
                  Rf
          +-----/\/\/-----+
          |               |
Vin -/\/\/+----|-\        |
     Rin       |  >-------+--- Vout
       GND ----|+/
```

The non-inverting input is grounded, so by rule 1 the inverting input also sits at 0 V (a *virtual ground*), and the current through $R_{in}$ is $V_{in}/R_{in}$. By rule 2 all of it continues through $R_f$, so

$$
V_{out} = -\frac{R_f}{R_{in}} V_{in}
$$

With $R_{in} = 10\text{ k}\Omega$ and $R_f = 100\text{ k}\Omega$, a 0.2 V input gives $-2$ V.

### Non-Ideal Op-Amps

In practice, real Op-Amps have two additional terminals for a positive supply and ground (or negative supply). The output clips at or before the supply voltages, and the rules stop holding there. The open-loop gain also falls with frequency, so the closed-loop bandwidth is roughly the gain-bandwidth product divided by the closed-loop gain.

## Related

- [[hardware/signal-conditioning/lecture-notes/lecture-3|Resistance]]
- [[hardware/signal-conditioning/lecture-notes/lecture-5|Thevenin's Theorem]]
- [[hardware/signal-conditioning/lecture-notes/lecture-6|Capacitors]]
- [[reference/cheatsheets/circuits/electricity|Electric Circuit Analysis]]
