---
title: Electricity
aliases:
  - signal-conditioning/lecture-notes/lecture-2
category: Signal Conditioning
tags:
  - electricity
  - electric current
  - voltage
  - power
  - alternating current
  - direct current
  - coulomb
date: 2024-01-05
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Lecture 2 of the signal conditioning course, on current, charge, energy and power, unit prefixes, the distinction between direct and alternating current, and worked problems on battery energy and average power.
sources:
  - title: Signal conditioning course, lecture 2
    type: lecture
---

Electric current is the rate at which charge flows past a point in a circuit, $I = dQ/dt$, and voltage is the energy per unit charge between two points. Their product is power, the rate at which a circuit delivers energy. Lecture 2 of the signal conditioning course defines these quantities and uses them to compute the energy stored in a battery from its rated voltage and capacity, and the average power drawn over a stated battery life.

## The water analogy

In the hydraulic analogy, a battery driving a light bulb corresponds to a pump driving water around a loop of pipe.

```txt
     +---[ 1.5 V battery ]---+
     |                       |
     +-----( light bulb )----+
```

Charge corresponds to a volume of water, current to the volume flow rate, and voltage to the pressure difference the pump maintains between its outlet and inlet. With no pressure difference there is no flow, and with no voltage across the bulb there is no current. The pump does not create water, and the battery does not create charge. It converts chemical potential energy into electrical potential energy, raising each coulomb that passes through it by 1.5 J, and the bulb converts that energy into light and heat. A narrow pipe, which limits the flow for a given pressure, corresponds to a [[hardware/signal-conditioning/lecture-notes/lecture-3|resistance]].

## Definitions

**Charge** ($Q$) is measured in coulombs (C). An electron carries charge $-e$, where the elementary charge $e = 1.602176634 \times 10^{-19}$ C exactly, a value fixed by the [2019 SI redefinition](https://www.bipm.org/en/measurement-units/si-defining-constants). One coulomb is therefore the charge of $1/e \approx 6.24 \times 10^{18}$ electrons.

**Current** ($I$) is the rate of flow of charge, measured in amperes (A). One ampere is one coulomb per second:

$$I = \frac{dQ}{dt}$$

In a metal wire the moving charges are electrons. By convention, current flows in the direction positive charge would move, out of the positive terminal of the battery, through the circuit and back into its negative terminal. Electrons move the opposite way.

**Voltage** ($V$), or potential difference, is the energy per unit charge between two points, measured in volts: 1 V = 1 J/C. Moving a charge $Q$ through a potential difference $V$ transfers an energy, in joules (J), of

$$E = QV$$

**Power** ($P$) is the rate at which energy is transferred, in joules per second, i.e. watts (W). Differentiating $E = QV$ at constant voltage gives

$$P = \frac{dE}{dt} = V\frac{dQ}{dt} = VI$$

For a resistor, substituting Ohm's law $V = IR$ gives two more forms:

$$P = VI = I^2R = V^2/R$$

## Unit prefixes

| Prefix | Factor |
|--------|--------|
| kilo (k) | $10^3$ |
| mega (M) | $10^6$ |
| giga (G) | $10^9$ |
| milli (m) | $10^{-3}$ |
| micro ($\mu$) | $10^{-6}$ |
| nano (n) | $10^{-9}$ |
| pico (p) | $10^{-12}$ |

## Constant vs. time-varying circuits

**Direct current** (DC) means voltages and currents are constant, like a 1.5 V battery.

**Alternating current** (AC) means voltages and currents change with time, like home wall power. A sinusoidal voltage has the form

$$v(t) = A\cos(\omega t), \qquad \omega = 2\pi f$$

where $A$ is the amplitude (peak voltage), $f$ the frequency in hertz and $\omega$ the angular frequency in radians per second.

The lecture wrote US wall power as $V(t) = 120\cos(2\pi \cdot 60\,\text{Hz} \cdot t)$. The 120 V figure is the nominal RMS (root-mean-square) voltage, the DC voltage that would deliver the same average power to a resistor. For a sinusoid the RMS value is $A/\sqrt{2}$, so the amplitude of a 120 V RMS line is $120\sqrt{2} \approx 170$ V:

$$v(t) \approx 170\cos(2\pi \cdot 60\,\text{Hz} \cdot t)\ \text{V}$$

## Nodal analysis

Nodal analysis assigns a voltage to each node (a point where components connect), measured from a chosen reference node, and applies [[hardware/signal-conditioning/lecture-notes/lecture-4|Kirchhoff's current law]] at each node, which yields a system of linear equations in the node voltages. A subcircuit can then be treated as a black box described only by the relation between voltage and current at its terminals, the idea behind the [[hardware/signal-conditioning/lecture-notes/lecture-5|Thevenin and Norton equivalents]].

## Worked problems

> [!warning] mAh is charge, not energy
> Battery capacity in mAh measures charge (1 mAh = 3.6 C), and multiplying it by the battery voltage gives energy. Two batteries with the same mAh rating but different voltages store different amounts of energy.

**iPhone battery energy.** The iPhone 7 Plus has a lithium-ion battery with a voltage of 3.8 V and a capacity of 2900 mAh. The energy it stores, in watt-hours and joules, is

$$2900\,\text{mAh} \times 3.8\,\text{V} = 11{,}020\,\text{mWh} = 11.02\,\text{Wh}$$

$$11.02\,\text{Wh} \times 3600\,\text{s/h} = 39.67\,\text{kJ}$$

The cell itself is [labelled 3.82 V and 11.10 Wh](https://www.gsmarena.com/iphone_7_plus_teardown_shows_2900mah_battery-news-20548.php).

**Standby power.** Apple rates the iPhone 7 Plus for [up to 16 days on standby](https://support.apple.com/en-au/111953), or 384 hours. Draining 2900 mAh over that time implies an average current and power of

$$I = \frac{2900\,\text{mAh}}{384\,\text{h}} = 7.55\,\text{mA}$$

$$P = 3.8\,\text{V} \times 7.55\,\text{mA} = 28.7\,\text{mW}$$

Equivalently, $11.02\,\text{Wh} / 384\,\text{h} = 28.7\,\text{mW}$.

**Tesla battery.** One kilowatt-hour is $1000\,\text{W} \times 3600\,\text{s} = 3.6\,\text{MJ}$, so a Tesla Model S with the 100 kWh pack stores

$$100\,\text{kWh} \times 3.6\,\text{MJ/kWh} = 360\,\text{MJ}$$

That is about 9,000 times the energy of the iPhone battery.

**Solar recharge time.** Bright sunlight has a power density of roughly 1 kW/m², and a solar panel converts sunlight to electricity at 20% efficiency. With 10 m² of panels covering the car, the charging power and the recharge time are

$$1\,\text{kW/m}^2 \times 10\,\text{m}^2 \times 0.2 = 2\,\text{kW} = 2000\,\text{J/s}$$

$$\frac{360 \times 10^6\,\text{J}}{2000\,\text{J/s}} = 180{,}000\,\text{s} = 50\,\text{hours}$$

The 1 kW/m² figure is clear-sky sunlight near midday, the irradiance at which panels are rated, so 50 hours of it spans several days of real daylight.

## Related

- [[hardware/signal-conditioning/lecture-notes/lecture-3|Resistance]]
- [[hardware/signal-conditioning/lecture-notes/lecture-4|Power Dissipation In a Resistor]]
- [[reference/cheatsheets/circuits/electricity|Electric Circuit Analysis]]
- [[reference/cheatsheets/circuits/components|Electronic Components]]
