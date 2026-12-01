---
title: Power Provisioning for a Warehouse-sized Computer
aliases:
  - systems-research/data-center-power-provisioning
category: Systems Research
tags:
  - datacenter
  - power
  - provisioning
  - utilization
  - paper-notes
date: 2025-03-12
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Review notes on Google's ISCA 2007 study of datacenter power, which finds cluster and datacenter peaks 7 to 28% below provisioned capacity and estimates how many extra servers power capping lets that gap host.
sources:
  - title: Power Provisioning for a Warehouse-sized Computer (ISCA 2007)
    url: https://static.googleusercontent.com/media/research.google.com/en//archive/power_provisioning.pdf
    type: paper
  - title: The Case for Energy-Proportional Computing (IEEE Computer, 2007)
    url: https://research.google/pubs/the-case-for-energy-proportional-computing/
    type: paper
---

[Power Provisioning for a Warehouse-sized Computer](https://static.googleusercontent.com/media/research.google.com/en//archive/power_provisioning.pdf) (Fan, Weber and Barroso, ISCA 2007) measures, for large-scale Google workloads, the gap between the power a datacenter is provisioned for and the power its machines draw, and estimates how many additional servers that gap could host under the same power budget.

Servers in a large group rarely reach their peaks at the same moment, so the group never draws the sum of its members' peaks. Provisioning for that sum leaves delivery capacity unused, and that capacity, more than electricity, dominates the cost of a facility.

## Problem

The paper puts construction at \$10 to \$20 per watt of peak critical power (power delivered to IT equipment), against about \$0.80 per watt-year for U.S. electricity. A 10 MW facility costs \$100M to \$200M to build and about \$8M a year to power at full draw. At \$11/W, with the facility at 85% of peak plus 50% cooling and conversion overhead, construction costs more than ten years of electricity.

Nameplate ratings overstate draw. The paper's example server has a 251 W nameplate but a measured maximum of 145 W under the most power-intensive benchmarks, less than 60% of the rating. Provisioning on measured per-machine peaks removes that error but still leaves the gap from peaks that do not coincide.

## Method

Rather than instrument thousands of machines, the authors estimate each server's power from its CPU utilization $u$, calibrated per machine class as

$$
P(u) = P_{\text{idle}} + (P_{\text{busy}} - P_{\text{idle}})\,(2u - u^{r}),
$$

with $r = 1.4$ fitted to benchmark measurements. The curve is concave. At $u = 0.5$ the factor $2u - u^r$ is about $0.62$, so a half-busy server draws 62% of the way from idle to busy power. Against measured PDU power the error stays below 1%, after removing a fixed offset from unmodeled loads such as network switches.

Power is aggregated over the distribution hierarchy: a rack of 40 machines, a PDU (power distribution unit) of 20 racks or about 800 machines, and a cluster of about 5,000. Clusters ran Websearch, Webmail and MapReduce, and a real datacenter ran a mix; the study covers groups of up to 15,000 servers over about six months. Each group's draw is normalized to its theoretical peak, the sum of every machine's measured maximum.

## Evidence

The gap widens with aggregation. Websearch racks reach about 98% of theoretical peak, but the Websearch cluster never exceeds 93%. Webmail racks reach 92% and the cluster 86%. The real datacenter stays between 52 and 72%.

If $p_{\max}$ is the highest observed fraction of peak, the same budget can host $1/p_{\max} - 1$ more machines. For the real datacenter that is $1/0.72 - 1 \approx 39\%$ more servers. The same calculation gives 7% for Websearch, 11% for MapReduce, 16% for Webmail and 17% for an even mix of the three. Mixed populations gain most because their peaks coincide least.

If power capping may engage 1% of the time, MapReduce can deploy 21.5% more machines and the real datacenter 44.7%. Websearch and Webmail alone are excluded, having little work to shed at peak.

In the model, CPU voltage and frequency scaling (DVS), applied as halving CPU power whenever utilization falls below a threshold, saves up to 23% of energy. Reducing idle power to 10% of peak saves 35 to 40% of energy for the three workloads, and for the real datacenter cuts peak power by over 30% and energy by more than half.

## Key insights

The aggregate peak of a large, diverse group is well below the sum of individual peaks, and that headroom can host more machines on an existing budget. **Power capping** is the safety valve that makes this oversubscription acceptable: a control loop monitors power and, near a threshold below the physical limit, deschedules low-priority work (see [[systems/scheduling/4-cluster-and-datacenter/cluster-scheduling-and-dominant-resource-fairness|cluster scheduling]]) or lowers CPU voltage and frequency. Because capping rarely engages at cluster and facility scale, it turns a hard provisioning limit into enforcement with a small, quantified cost.

The paper calls rack-level oversubscription "quite risky", since single-workload racks do approach their peak, and favors oversubscribing across thousands of servers.

Idle power in the studied servers is "generally never below 50% of peak", so lowering it reduces both energy and the peak that must be provisioned. Servers should be power-efficient across their whole activity range, an argument Barroso and Hölzle develop as [energy-proportional computing](https://research.google/pubs/the-case-for-energy-proportional-computing/) the same year.

## Assumptions and limits

- Power is modeled from CPU utilization, so workloads whose power depends mostly on memory, disk or accelerators may fit the model less well.
- Only critical power is analyzed. Cooling and conversion losses are treated as a fixed tax over it, which the authors say holds approximately in well-designed facilities.
- The data come from one company's pre-2007 workloads and hardware; the gap depends on workload mix and idle power, and both have changed.
- Capping assumes throttleable work exists at the moment of overdraw.

## Open questions

- How well does the fixed-tax model of cooling and conversion overhead hold across climates, seasons and facility designs?
- How does the oversubscription headroom change as servers become more energy-proportional?

## Sources

- [Power Provisioning for a Warehouse-sized Computer](https://static.googleusercontent.com/media/research.google.com/en//archive/power_provisioning.pdf), Fan, Weber, and Barroso, ISCA 2007.
- [The Case for Energy-Proportional Computing](https://research.google/pubs/the-case-for-energy-proportional-computing/), Barroso and Hölzle, IEEE Computer 40, 2007.

## Related notes

- [[hardware/signal-conditioning/lecture-notes/lecture-1|C-SWAP: Cost, Size, Weight and Power]]
- [[systems/scheduling/4-cluster-and-datacenter/cluster-scheduling-and-dominant-resource-fairness|Cluster Scheduling and Dominant Resource Fairness]]
