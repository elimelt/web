---
title: Scheduling Benchmarks and Simulators
category: Scheduling
tags:
  - scheduling
  - queueing
  - benchmarks
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Five small Python simulators to change and run, for a queue, CPU policies, packet scheduling, work stealing and LLM request scheduling, with what each one prints.
---

Each of these five short Python programs models a scheduler or a queue. They need only Python 3.10 or later, and are small enough to modify, for example with another size distribution or another rule for choosing the next job. They model no real kernel, router or server.

| Program | What it models | What it printed |
| --- | --- | --- |
| `queue_sim.py` | [[systems/scheduling/0-foundations/queueing-models-and-tail-latency\|One server, random arrivals]], exponential service of 1 ms on average, 80% load | Mean response 4.86 ms, where [[systems/scheduling/0-foundations/queueing-theory\|the formula]] gives 5. The 99th percentile is 22.7 ms. |
| `cpu_policies.py` | 40 jobs of 1 to 20 units, all arriving within the first 10, under [[systems/scheduling/1-single-resource/fifo-sjf-srpt-rr-and-mlfq\|FIFO, SJF, SRPT and round robin]] | Mean response 251, 168, 167 and 320 units |
| `packet_fairness.py` | Three flows with packets of 64, 1,500 and 512 bytes, stopped after 10 rounds | Round robin sent 640, 15,000 and 5,120 bytes. [[systems/scheduling/3-network-and-packet/fair-queueing-wfq-and-drr\|Deficit round robin]] sent 2,560, 4,500 and 5,120, and the first flow had no more to send. |
| `work_stealing.py` | 2,000 equal tasks dealt at random to 8 workers, [[systems/scheduling/2-parallel-and-multiprocessor/work-stealing-affinity-and-numa\|which steal when they run out]] | 58 steals, 18 by the busiest thief |
| `llm_batching.py` | 256 requests that share [[systems/scheduling/5-ml-and-serving/request-scheduling-for-llm-serving\|a token budget per step]] and a limit on cached tokens | First token after 555 steps on average, last after 1,093 |

These are results of simulations with the seeds below, run on 29 December 2026 with Python 3.13.

```sh
cd notes/content/systems/scheduling/benchmarks
python3 queue_sim.py --rho 0.8 --jobs 20000 --seed 0
python3 cpu_policies.py --jobs 40 --seed 0 --quantum 2
python3 packet_fairness.py --rounds 10 --quantum 512
python3 work_stealing.py --workers 8 --tasks 2000 --seed 0
python3 llm_batching.py --requests 256 --seed 0
```

`packet_fairness.py` runs 200 rounds unless told otherwise. By then every flow is empty, and both rules have sent the same as FIFO, which the program also prints. Use a small number of rounds to see a difference.

Each subject has a note with a fuller simulator, tested and with its results saved.
