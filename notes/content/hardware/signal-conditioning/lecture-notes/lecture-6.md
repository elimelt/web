---
title: Capacitors
aliases:
  - signal-conditioning/lecture-notes/lecture-6
category: Signal Conditioning
tags:
  - capacitance
  - inductance
  - impedance
  - complex numbers
  - phasors
  - energy storage
date: 2024-01-17
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: draft
description: Lecture 6 of the signal conditioning course, on capacitors and inductors as energy storage elements, the complex representation of AC signals, phasors and impedance, with a worked RC low-pass example.
sources:
  - title: Signal conditioning course, lecture 6
    type: lecture
  - title: Horowitz and Hill, The Art of Electronics, 3rd ed., sections 1.4, 1.5 and 1.7
    type: book
---

Capacitors and inductors store energy, and their voltage and current are related by a time derivative, so their behavior depends on frequency. Representing sinusoids as complex numbers (phasors) turns each derivative into multiplication by $j\omega$. Each element then has an impedance, and AC circuits are analyzed with the same rules as resistive circuits.

## Capacitors

A capacitor stores energy in the electric field between two conductors (plates) separated by an insulator. Capacitance is the ratio of stored charge to voltage, measured in farads (F):

$$
C = \frac{Q}{V}
$$

Differentiating $Q = CV$ with respect to time gives the current through the capacitor:

$$
I_C = C\frac{dV}{dt}
$$

Integrating the power $VI_C = CV\,dV/dt$ from zero voltage gives the stored energy:

$$
E = \frac{1}{2}CV^2
$$

Two consequences follow from $I_C = C\,dV/dt$. With a constant voltage the current is zero, so in DC steady state a capacitor is an open circuit. And a step change in voltage would require infinite current, so the voltage across a capacitor changes continuously. A capacitor passes changing signals and blocks DC; in series with the signal, followed by a resistor to ground, it forms a high-pass filter.

## Inductors

An inductor stores energy in the magnetic field produced by current in a coil of wire. Inductance is measured in henrys (H), and the voltage across an inductor is

$$
V_L = L\frac{dI}{dt}
$$

The stored energy, by the same integration as for the capacitor, is

$$
E = \frac{1}{2}LI^2
$$

With a constant current the voltage is zero, so in DC steady state an inductor is a short circuit, and the current through it changes continuously. An inductor passes DC and impedes changing signals; in series with the signal, followed by a resistor to ground, it forms a low-pass filter.

## Complex numbers for AC signals

Electrical engineering writes the imaginary unit as $j$, with $j^2 = -1$, because $i$ denotes current. Euler's formula connects complex exponentials to sinusoids:

$$
e^{j\theta} = \cos\theta + j\sin\theta
$$

A complex number $z$ can be written in polar form as $|z|e^{j\theta}$. Multiplying two complex numbers multiplies their magnitudes and adds their angles. Applied to signals, multiplying by a positive real number scales the amplitude, multiplying by $e^{j\phi}$ shifts the phase by $\phi$, and multiplying by a general complex number does both.

During analysis a sinusoid is represented as a complex exponential, and the physical signal is the real part of the result. With angular frequency $\omega = 2\pi f$ (radians per second),

$$
A\cos(\omega t + \phi) = \operatorname{Re}\left\{A e^{j\phi}e^{j\omega t}\right\}
$$

## Phasors

In a linear circuit driven by one sinusoid, every voltage and current in steady state is a sinusoid at the same frequency $\omega$. The factor $e^{j\omega t}$ is common to all of them, so each signal is described by the complex number left after dropping it, its phasor. The phasor of $A\cos(\omega t + \phi)$ is $Ae^{j\phi}$: its magnitude is the amplitude and its angle is the phase.

The derivative of $e^{j\omega t}$ is $j\omega e^{j\omega t}$, so differentiating a signal multiplies its phasor by $j\omega$. The element laws then become algebraic. For a capacitor, $I_C = C\,dV/dt$ becomes $I = j\omega C\,V$; for an inductor, $V_L = L\,dI/dt$ becomes $V = j\omega L\,I$.

## Impedance

Impedance is the ratio $Z = V/I$ of voltage phasor to current phasor, the AC generalization of resistance. From the phasor element laws,

$$
Z_{cap} = \frac{1}{j\omega C}, \quad Z_{ind} = j\omega L, \quad Z_{res} = R
$$

The capacitor's impedance falls with frequency and the inductor's rises, matching their DC behavior. Because $1/j = -j$ has angle −90°, the current through a capacitor leads its voltage by 90°; the current through an inductor lags its voltage by 90°. Ohm's law $V = IZ$, the series and parallel combination rules for [[hardware/signal-conditioning/lecture-notes/lecture-3|resistors]] and [[hardware/signal-conditioning/lecture-notes/lecture-5|Thevenin equivalents]] all carry over with complex $Z$.

> [!tip] Sanity check at the frequency extremes
> As $\omega \to 0$, $Z_{cap} \to \infty$ (open circuit) and $Z_{ind} \to 0$ (short circuit). As $\omega \to \infty$ the roles are reversed. Evaluating a derived transfer function at these two limits detects many algebraic errors before any plot is made.

## Worked example: RC low-pass filter

A resistor $R$ in series with the input, followed by a capacitor $C$ to ground, is a [[hardware/signal-conditioning/lecture-notes/lecture-4|voltage divider]] with $Z_{cap}$ in place of the lower resistor:

$$
\frac{V_{out}}{V_{in}} = \frac{Z_{cap}}{R + Z_{cap}} = \frac{1}{1 + j\omega RC}
$$

Take $R = 2.2\ \text{k}\Omega$, $C = 100\ \text{nF}$ and a 1 kHz input. Then $\omega = 6283\ \text{rad/s}$ and $Z_{cap} = 1/(j \cdot 6283 \cdot 10^{-7}) = -j\,1592\ \Omega$. The divider gives

$$
\frac{V_{out}}{V_{in}} = \frac{-j\,1592}{2200 - j\,1592}
$$

The denominator has magnitude $\sqrt{2200^2 + 1592^2} = 2715\ \Omega$ and angle $-35.9^\circ$. The numerator has magnitude $1592\ \Omega$ and angle $-90^\circ$. The output is therefore $1592/2715 = 0.586$ times the input amplitude and lags it by $90^\circ - 35.9^\circ = 54.1^\circ$.

As $\omega \to 0$ the ratio tends to 1 and as $\omega \to \infty$ it tends to 0. At $\omega RC = 1$, the cutoff frequency $f_c = 1/(2\pi RC) = 723\ \text{Hz}$, the magnitude is $1/\sqrt{2}$ (−3 dB) and the phase is −45°. Exchanging $R$ and $C$ gives the high-pass response $j\omega RC/(1 + j\omega RC)$ with the same cutoff.

## Related

- [[hardware/signal-conditioning/lecture-notes/lecture-2|Electricity]]
- [[hardware/signal-conditioning/lecture-notes/lecture-3|Resistance]]
- [[hardware/signal-conditioning/lecture-notes/lecture-4|Power Dissipation In a Resistor]]
- [[hardware/signal-conditioning/lecture-notes/lecture-5|Thevenin's Theorem]]
- [[reference/cheatsheets/circuits/components|Electronic Components]]
- [[reference/cheatsheets/circuits/electricity|Electric Circuit Analysis]]
