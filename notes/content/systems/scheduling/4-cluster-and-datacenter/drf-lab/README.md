---
title: DRF Lab
category: Scheduling
tags:
  - resource-sharing
  - benchmarks
date: 2026-11-30
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: The scripts and results behind the note on dominant resource fairness. They replay a Google cluster trace from 2011 under DRF, a sum of shares, market prices, CPU shares and slots.
sources:
  - title: Google cluster data, ClusterData 2011 traces
    url: https://github.com/google/cluster-data/blob/master/ClusterData2011_2.md
    type: dataset
---

These scripts produced the trace results in [[systems/scheduling/4-cluster-and-datacenter/cluster-scheduling-and-dominant-resource-fairness|Cluster Scheduling and Dominant Resource Fairness]]. Everything they print is simulated: the tasks' requests and the machines' sizes come from the trace, the schedulers don't.

They need Python 3, NumPy and pandas, and ran with Python 3.13 and NumPy 2.5.

```sh
cd notes/content/systems/scheduling/4-cluster-and-datacenter/drf-lab
sh fetch.sh data
python3 -I prep.py data arr
python3 -I pooled.py arr pooled.json
python3 -I placement.py arr placement.json
python3 -I summarize.py pooled.json placement.json summary.json
```

| Script | What it does |
| --- | --- |
| `fetch.sh` | Downloads machine sizes and 8 of the 500 parts of the task events, about 24 MB |
| `prep.py` | Keeps the first submission of each task, in order, one file per part. A part is a window of about 1.4 hours. |
| `pooled.py` | Treats the cluster as one large machine and tasks as divisible. Takes seconds. |
| `placement.py` | Puts whole tasks on separate machines. Takes a few minutes. |
| `summarize.py` | Medians and ranges over windows, or over windows and seeds |
| `fill_ref.py` | Hands out whole tasks in exact fractions, as a second opinion for tests |

The three `.json` files are in this folder. The download and the arrays in `arr` are not.

## The pooled cluster

Each user of a window asks for its mean task again and again, without end. `pooled.py` divides the cluster by the largest share (DRF), by the sum of the shares, and by market prices with equal budgets (CEEI). It records how full CPUs and memory get, how many users end below an equal part, and the most that a user gains by a false claim.

Claims are the true CPU and memory demand, each multiplied by a factor from 0.25 to 4. They are tried for the 20 users with the most tasks in each window, and again in a cluster of only the 4 users with the most tasks.

## Tasks on machines

`placement.py` takes a tenth of a window's tasks and draws real machine sizes until capacity reaches half the demand. The user with the lowest score places the next task on the first machine with room, and a user whose next task fits on no machine gets no more. The score is the largest share, the sum of the shares, the CPU share, or the number of slots held, with 4 to 64 slots per machine.

There are 8 windows with 5 seeds each. For the first two scores, each of the 5 users with the most tasks also tries false claims, unless all its tasks were placed: 1.5 or 2 times its CPUs or its memory, or 1.5 times both.

## The reference

`python3 -I fill_ref.py out.json` writes 300 random clusters with the order in which tasks are granted. The note's own program is tested against its `fill` function.
