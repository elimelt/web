---
title: Sequential Logic (SL)
aliases:
  - hardware-design/369/sequential-logic
  - hardware/digital-design/369/sequential-logic
category: Hardware Design
tags:
  - sequential logic
  - digital systems
  - finite state machines
  - flip-flops
  - clock signals
date: 2024-05-17
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Feedback as the source of state in circuits, the D flip-flops and registers that synchronize signals with a clock, and the timing constraints that set the maximum clock frequency.
sources:
  - title: UW CSE 369 lecture notes
    type: lecture
---

Sequential logic is logic whose outputs depend on its present inputs and on stored state. The state is held through *feedback*, in contrast to [[hardware/digital-design/combinational-logic|combinational logic]], whose outputs are functions of the present inputs alone. The simplest storage element is a pair of cross-coupled inverters: each drives the input of the other, so the loop holds either 0 or 1 indefinitely. Latches and flip-flops add inputs that control when a new value is written into such a loop.

In a synchronous design, registers clocked by a common clock separate blocks of combinational logic. A register samples the output of the block feeding it only at clock edges, so the glitches and intermediate values that appear while the block settles never reach downstream logic, provided the output settles before the next edge. A **finite state machine (FSM)** is the main application: a register holds the current state, and combinational logic computes the next state and the outputs from it.

## Positive edge-triggered D flip-flop

On the rising edge of the clock, the flip-flop samples its input $D$ and transfers it to its output $Q$. At all other times $Q$ does not respond to changes on $D$ and holds the previously sampled value. This *synchronizes* the input with the clock: input changes take effect only at rising clock edges. A level-sensitive (positive) latch, by contrast, passes $D$ through to $Q$ for as long as the clock is high, so a change on $D$ during that time reaches $Q$ immediately.

## Registers

An $n$-bit register is $n$ flip-flops sharing a clock. Registers often have a `reset` input that forces them to a known state. With a synchronous reset, as written in SystemVerilog by `always_ff @(posedge clk) if (reset) ...`, the register loads the reset value at a rising clock edge while `reset` is high. An asynchronous reset acts as soon as it is asserted, without waiting for an edge.

## Flip-flop timing

- **Setup time** $t_{setup}$: how long the input must be stable *before* the clock trigger for a proper read.
- **Hold time** $t_{hold}$: how long the input must be stable *after* the clock trigger for a proper read.
- **Clock-to-Q delay** $t_{clk\text{-}to\text{-}Q}$: how long the output takes to change after a clock trigger.

Let $t_{input, i}$ be the time at which the input of a register changes for the $i$-th time within a clock cycle, measured from the clock edge. Every change must land in the window

$$
t_{hold} \le t_{input, i} \le t_{period} - t_{setup}
$$

The lower bound keeps the input stable long enough after the edge for the old value to latch. The upper bound leaves the input stable for the setup window before the next edge.

A path into a register starts either at another register, whose output changes $t_{clk\text{-}to\text{-}Q}$ after the edge, or at an external input. The formulas below follow the course in treating an external input as changing at the clock edge, so a path from it contributes only its combinational delay. In the formulas, `_reg` and `_input` mark which kind of path a combinational delay belongs to. External inputs that are not synchronized to the clock can change at any time and may violate either bound.

### Minimum delay

If the shortest path to a register input is too short, the input can change before the state is locked in, violating $t_{hold}$:

```plaintext
min_delay = min(clk_to_q + min_cl_reg, min_cl_input)
min_delay >= t_hold
```

> [!warning] A slower clock never fixes a hold violation
> The hold constraint compares `min_delay` against $t_{hold}$, and the clock period appears nowhere in it. If the shortest path is too fast, the only fix is adding delay to that path or using a flip-flop with a smaller hold time. Slowing the clock adds margin only against setup violations.

### Maximum clock frequency

The clock can only run as fast as the slowest path that must deliver a correct next state to a register:

```plaintext
max_delay  = max(clk_to_q + max_cl_reg, max_cl_input)
min_period = max_delay + t_setup
max_freq   = 1 / min_period
```

### Worked example

Take flip-flops with $t_{clk\text{-}to\text{-}Q} = 1$ ns, $t_{setup} = 1$ ns and $t_{hold} = 0.5$ ns. One register feeds itself through logic with delays between 2 ns and 6 ns, and an external input reaches the same register through logic with delays between 0.3 ns and 4 ns.

- Setup: `max_delay` $= \max(1 + 6,\ 4) = 7$ ns, so the minimum period is $7 + 1 = 8$ ns and the maximum frequency is $1/(8\text{ ns}) = 125$ MHz.
- Hold: `min_delay` $= \min(1 + 2,\ 0.3) = 0.3$ ns $< 0.5$ ns, a hold violation on the input path. Any clock period leaves it in place. Adding at least 0.2 ns of delay (for example, buffers) to that path fixes it, and raises that path's maximum delay to 4.2 ns, which is still below 7 ns.

## Related

- [[hardware/digital-design/waveform-diagram|Waveform Diagrams]]
- [[hardware/digital-design/algorithmic-state-machines|Algorithmic State Machines]]
- [[hardware/digital-design/static-timing-analysis|Static Timing Analysis]]
- [[hardware/digital-design/verilog-review|SystemVerilog Review]] (latches and flip-flops in SystemVerilog)
