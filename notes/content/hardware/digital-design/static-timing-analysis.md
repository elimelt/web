---
title: Static Timing Analysis
aliases:
  - hardware-design/371/static-timing-analysis
  - hardware/digital-design/371/static-timing-analysis
category: Hardware Design
tags:
  - timing analysis
  - verilog
  - systemverilog
  - setup time
  - hold time
date: 2025-05-17
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: The setup, hold and clock-to-Q constraints on register inputs, the bounds they place on combinational delay between registers, slack and clock skew, and the stages of the FPGA flow at which static timing analysis runs.
sources:
  - title: UW CSE/EE 371 lecture notes
    type: lecture
  - title: "Intel Quartus Timing Analyzer: Timing Paths"
    url: https://intel.com/content/www/us/en/docs/programmable/683068/current/timing-paths.html
    type: docs
  - title: "Intel Quartus Design Compilation: Post-Synthesis STA"
    url: https://www.intel.com/content/www/us/en/docs/programmable/683236/23-3/post-synthesis-static-timing-analysis-sta.html
    type: docs
  - title: Harris and Harris, Digital Design and Computer Architecture, Section 3.5
    type: textbook
---

Static timing analysis (STA) verifies, without simulation, that every register input in a synchronous circuit is stable throughout a window around each clock edge, which extends from the setup time before the edge to the hold time after it.

The analysis converts these constraints into inequalities on the delays of the combinational paths between registers and checks them for the longest and shortest paths. It needs no input vectors, so it covers every path in the netlist, including paths a testbench never exercises.

## Sequential timing constraints

- $t_s$ (**Setup Time**): The minimum time before the clock edge that the data input must be stable, so the flip-flop latches the data correctly.
- $t_h$ (**Hold Time**): The minimum time after the clock edge that the data input must remain stable, so the data doesn't change before the flip-flop latches it.
- $t_{co}$ (**Clock-to-Q Delay**): The time from the clock edge until the flip-flop output changes, i.e. the time for data to propagate through the flip-flop.

Let $t_{\text{input}, i}$ be the time of the $i$-th change of a register input within a clock cycle, measured from the clock edge, and let $T_{clk}$ be the clock period. Every change must fall in the gap between the hold window of one edge and the setup window of the next:

```txt
edge k                       edge k+1
|<-t_h->|             |<-t_s->|
| hold  |  input may  | setup |
|       |  change     |       |
0      t_h     T_clk - t_s  T_clk
```

$$
t_{h} \leq t_{\text{input}, i} \leq T_{clk} - t_{s} ~ \forall i
$$

The window imposes two constraints:

- $t_{\text{input}, i} \geq t_h$: The input must stay stable for at least the hold time after the clock edge, which protects the value captured at edge $k$.
- $t_{\text{input}, i} \leq T_{clk} - t_s$: The input must settle early enough to be stable for the setup time before the next clock edge, which protects the value captured at edge $k+1$.

When reasoning about combinational delay between registers, the hold constraint is determined by the fastest possible path and the setup constraint by the slowest. Hold analysis therefore uses the shortest path through the circuit, and setup analysis the longest.

The canonical path runs from a launching register through combinational logic to a capturing register, with both registers on the same clock:

```mermaid
flowchart LR
    clk["clk"] --> r1
    clk --> r2
    r1["Launch register"] -- "t_co after edge" --> cl["Combinational logic, delay t_comb"]
    cl --> r2["Capture register"]

    style r1 fill:#e3f2fd,stroke:#1565c0
    style r2 fill:#e3f2fd,stroke:#1565c0
    style cl fill:#e8f5e9,stroke:#2e7d32
```

> [!abstract] Register-to-register timing inequalities
> The capture register's input changes $t_{co} + t_{comb}$ after the clock edge. Substituting that into the window above gives one inequality per constraint:
>
> $$t_{co} + t_{comb,max} \leq T_{clk} - t_s \qquad \text{(setup, longest path)}$$
>
> $$t_{co} + t_{comb,min} \geq t_h \qquad \text{(hold, shortest path)}$$
>
> Strictly, the setup inequality takes the maximum clock-to-Q delay and the hold inequality the minimum one (the contamination delay); course problems usually give a single $t_{co}$. The clock period does not appear in the hold inequality, so a slower clock cannot fix a hold violation ([[hardware/digital-design/sequential-logic#Minimum delay|Sequential Logic]]).

A typical exam problem gives $t_{co}$, $t_{h}$, $t_{s}$, and $T_{clk}$ and asks for the range of tolerable delays for one component, or how late an input may change after the clock edge. Find the longest and shortest paths through that component, write the two inequalities, and solve for the unknown delay.

## Slack

A timing analyzer reports each check as a slack, the margin by which the constraint holds; negative slack is the amount by which it is missed ([Intel](https://www.intel.com/content/www/us/en/docs/programmable/683243/22-3/clock-setup-analysis.html)). For a register-to-register path,

$$\text{setup slack} = (T_{clk} - t_s) - (t_{co} + t_{comb,max})$$

$$\text{hold slack} = (t_{co} + t_{comb,min}) - t_h$$

As a worked example, take $t_{co} = 1$ ns, $t_s = 2$ ns, $t_h = 1.5$ ns and $T_{clk} = 10$ ns (100 MHz), with combinational logic whose longest path is 6 ns and shortest path 0.3 ns.

- Setup slack is $(10 - 2) - (1 + 6) = 1$ ns, so setup is met. The smallest period that still meets it is $t_{co} + t_{comb,max} + t_s = 9$ ns, a maximum clock frequency of about 111 MHz.
- Hold slack is $(1 + 0.3) - 1.5 = -0.2$ ns, so hold is violated: the next value arrives 0.2 ns before the hold window closes. Changing $T_{clk}$ leaves this unchanged. Adding at least 0.2 ns to the shortest path fixes it, provided the longest path grows by no more than its 1 ns of setup slack.

## Clock skew

The inequalities above assume the clock edge reaches both registers at the same instant. Let the skew $\delta$ be the arrival time of the edge at the capture register minus its arrival time at the launch register. The capture window then shifts by $\delta$:

$$t_{co} + t_{comb,max} \leq T_{clk} + \delta - t_s \qquad \text{(setup)}$$

$$t_{co} + t_{comb,min} \geq t_h + \delta \qquad \text{(hold)}$$

Positive skew adds $\delta$ to the setup budget and removes it from the hold margin; negative skew does the reverse. Hand analyses often subtract a worst-case unsigned skew from both margins (Harris and Harris, Section 3.5). A timing analyzer computes skew for each register pair from its clock path delays.

## In practice

In the FPGA design flow covered in the course, static timing analysis runs twice. After synthesis it analyzes the synthesized netlist with estimated delays: Quartus uses cell delays and an average-value interconnect model, with no routing ([Intel](https://www.intel.com/content/www/us/en/docs/programmable/683236/23-3/post-synthesis-static-timing-analysis-sta.html)). After place and route it analyzes the fitted netlist with actual routing delays, which is the result that reflects the programmed device.

### Circuit path categorization

The Quartus Timing Analyzer distinguishes three kinds of paths ([Intel](https://intel.com/content/www/us/en/docs/programmable/683068/current/timing-paths.html)):

- **Data paths** run between inputs, sequential elements, and outputs. Setup and hold checks apply to these.
- **Clock paths** run from device ports or internally generated clocks to the clock pins of sequential elements. Their delays determine the skew between registers.
- **Asynchronous paths** run between inputs and the asynchronous set and clear pins of sequential elements. Recovery and removal checks, the analogues of setup and hold, apply to these.

## Related

- [[hardware/digital-design/waveform-diagram|Waveform Diagrams]]
- [[hardware/digital-design/sequential-logic|Sequential Logic]]
- [[hardware/digital-design/algorithmic-state-machines|Algorithmic State Machines]]
