---
title: "C-SWAP: Cost, Size, Weight and Power"
aliases:
  - signal-conditioning/lecture-notes/lecture-1
category: Signal Conditioning
tags:
  - c-swap
  - embedded systems
  - power
  - hardware
  - energy constraints
  - heat dissipation
date: 2024-01-03
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: draft
description: The cost, size, weight and power (C-SWAP) constraints on embedded hardware, from lecture 1 of a signal conditioning course, with estimates of battery mass and of temperature rise.
sources:
  - title: Signal conditioning course, lecture 1
    type: lecture
  - title: Panasonic NCR18650B lithium-ion cell datasheet
    type: datasheet
    url: https://files.batteryjunction.com/frontend/files/Panasonic-NCR18650B.pdf
---

C-SWAP stands for cost, size, weight and power, the constraints that shape the design of embedded hardware.

## Cost

Cost depends mainly on whether the device is consumable or reusable, since a consumable must be inexpensive enough to discard.

## Size and weight

Size and weight are in many cases driven by power, because batteries tie stored energy to mass and volume. The Panasonic NCR18650B lithium-ion cell stores 243 Wh/kg and 676 Wh/L ([datasheet](https://files.batteryjunction.com/frontend/files/Panasonic-NCR18650B.pdf)). A device drawing an average of 10 mW for a year consumes

$$E = 0.010\,\text{W} \times 8766\,\text{h} \approx 88\,\text{Wh},$$

which is 360 g and 130 cm³ of such cells. At 1 mW it is 36 g, since battery mass scales linearly with average power.

## Power

Power determines how long the device runs between charges, and it also sets the thermal budget, since nearly all the power a device draws is dissipated inside it as heat.

The lecture's rule of thumb was that 10 mW/cm³ of dissipation raises device temperature about 2 °C. Heat leaves through the surface, so an isothermal device settles at

$$\Delta T = \frac{P}{hA}$$

above ambient, for surface area $A$ and heat transfer coefficient $h$. In still air $h$ is roughly 10 W/(m²·K), from free convection (2 to 25 for gases, per Incropera Table 1.1) plus radiation (about 5.5 near 300 K). A 1 cm cube dissipating 10 mW through 6 cm² rises $0.010 / (10 \times 6 \times 10^{-4}) \approx 1.7$ K, matching the rule.

The rule holds only near that size, because at fixed power density the dissipated power grows with the cube of linear size and the surface area with its square. $\Delta T$ therefore grows in proportion to size, and a 10 cm cube at 10 mW/cm³ rises about 17 K.

A device's power draw divides among sensing, computing and communication. The largest of these by average power determines where optimization has the most effect.

Average power is active power times duty cycle, the fraction of time the part is active. A radio drawing 15 mW for 1% of the time averages 0.15 mW, less than an always-on 0.5 mW sensor.

## Related

- [[hardware/signal-conditioning/lecture-notes/lecture-2|Electricity]]
- [[hardware/signal-conditioning/lecture-notes/lecture-4|Power Dissipation In a Resistor]]
- [[systems/research/data-center-power-provisioning|Power Provisioning for a Warehouse-sized Computer]]
