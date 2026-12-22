---
title: DRF Lab
category: Scheduling
tags:
  - dominant resource fairness
  - cluster scheduling
  - benchmarks
date: 2026-11-30
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Simulations of DRF, asset fairness, CEEI, CPU-only fairness and slot-based scheduling on the Google 2011 cluster trace, and the exact-arithmetic reference for the progressive filling figure.
sources:
  - title: Google cluster data, ClusterData 2011 traces
    url: https://github.com/google/cluster-data/blob/master/ClusterData2011_2.md
    type: dataset
---

These scripts produce the measurements in
[[systems/scheduling/4-cluster-and-datacenter/cluster-scheduling-and-dominant-resource-fairness|Cluster Scheduling and Dominant Resource Fairness]].
They need Python 3.13, NumPy 2.5 and pandas, and no other packages.

```sh
sh fetch.sh data                     # ~24 MB from storage.googleapis.com/clusterdata-2011-2
python3 -I prep.py data arr          # first SUBMIT of each task per window -> arr/*.npz
python3 -I pooled.py arr pooled.json         # experiment 1, ~20 s
python3 -I placement.py arr placement.json   # experiment 2, ~2.5 min on 2 shared cores
python3 -I summarize.py pooled.json placement.json summary.json
python3 -I fill_ref.py ../../../../../quartz-site/plugins/mdx/test/drf-filling.fixture.json
```

- `pooled.py`: models one Leontief user per trace user (mean request vector,
  unbounded backlog) on pooled divisible capacity, and allocates it by DRF,
  asset fairness and CEEI (Eisenberg-Gale, solved on the one free price ratio
  by golden-section search). It reports utilization, sharing-incentive violations, and the largest
  gain from scaling one's stated CPU and memory demand by factors in
  {0.25, ..., 4} (top 20 users of each window, and a 4-user cluster of the
  4 largest users).
- `placement.py`: takes a 10% sample of a window's tasks in submission order
  and samples real machine shapes until capacity is at least half the demand
  on each resource. It places tasks first-fit, with progressive filling by
  DRF, asset fairness, CPU share alone, and slot counts with 4 to 64 slots per
  machine, over 8 windows x 5 seeds. It also re-runs DRF and asset fairness
  with each of the 5 largest users inflating its stated requests (x1.5 or x2
  on CPU, memory or both).
- `fill_ref.py`: computes progressive filling in exact arithmetic, as the
  independent reference for the interactive figure's tests.

The outputs `pooled.json`, `placement.json` and `summary.json` are committed.
