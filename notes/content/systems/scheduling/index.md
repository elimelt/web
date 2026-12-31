---
title: Scheduling
category: Scheduling
tags:
  - scheduling
  - queueing
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: "Notes on scheduling for processors, network links, clusters and model servers: queueing theory, single-processor policies, multiprocessors, fair sharing, overload and LLM serving."
---

A scheduler decides which of the waiting jobs a processor, link, cluster or model server handles next. These notes cover scheduling policies and the queueing theory that predicts waiting times.

## Queueing theory

If the subject is new to you, read the first two before the other sections.

1. [[systems/scheduling/0-foundations/littles-law-and-bottleneck-analysis|Little's law]]: the bounds that it places on throughput and response time.
2. [[systems/scheduling/0-foundations/queueing-theory|Queueing theory]]: the mean wait in a queue, and why it grows as $1/(1-\rho)$ with the load $\rho$ when jobs arrive at random.
3. [[systems/scheduling/0-foundations/queueing-models-and-tail-latency|Queueing models and tail latency]]: five changes to a service compared by 99th percentile latency (p99).

<span id="my-requests-are-slow"></span>

## Request scheduling in services

- [[systems/distributed-systems/scaling/load-balancing|Load balancing]]: how many servers to compare before sending a request, and whose load counts to use.
- [[systems/scheduling/4-cluster-and-datacenter/admission-control-backpressure-overload|Admission control]]: how retries prolong an overload, and which limits prevent it.
- [[systems/scheduling/5-ml-and-serving/request-scheduling-for-llm-serving|Request scheduling for LLM serving]]: processing long prompts in pieces (chunked prefill), batch slots and fairness between clients.

<span id="tasks-share-one-processor"></span>

## One processor

- [[systems/scheduling/1-single-resource/fifo-sjf-srpt-rr-and-mlfq|FIFO, SJF, SRPT, RR and MLFQ]]: first in first out, shortest job first, shortest remaining processing time, round robin and multilevel feedback queues, compared by response time.
- [[systems/scheduling/1-single-resource/uniprocessor-scheduling|Uniprocessor scheduling]]: proportional shares by lottery and stride scheduling, and shares measured on Linux.
- [[systems/scheduling/1-single-resource/real-time-scheduling-edf-and-rate-monotonic|EDF and rate monotonic]]: tests for whether periodic tasks meet their deadlines.
- [[systems/operating-systems/kernels-and-processes/linux-scheduler-internals|Linux scheduler internals]]: how the kernel selects the next task. It builds on uniprocessor scheduling.

<span id="one-program-runs-on-many-cores"></span>

## Several processors

- [[systems/scheduling/2-parallel-and-multiprocessor/multiprocessor-scheduling|Multiprocessor scheduling]]: per-CPU queues, gang scheduling and space sharing.
- [[systems/scheduling/2-parallel-and-multiprocessor/work-stealing-affinity-and-numa|Work stealing]]: how idle workers take tasks from the deques of others, and a bound on the number of steal attempts.
- [[systems/scheduling/2-parallel-and-multiprocessor/numa-aware-scheduling-and-locality|NUMA]]: when a thread should move to another node (a processor socket with its own memory), and when its memory should follow.
- [[algorithms/graphs/DAGs|Directed acyclic graphs]]: ordering tasks that depend on each other, and why a fourth worker can lengthen a schedule.

<span id="many-users-share-a-link-or-a-cluster"></span>

## Links and clusters

- [[systems/scheduling/3-network-and-packet/fair-queueing-wfq-and-drr|Fair queueing]]: equal shares of a link, with packets of different sizes.
- [[systems/scheduling/4-cluster-and-datacenter/cluster-scheduling-and-dominant-resource-fairness|Dominant resource fairness]]: fair shares of several resources, such as CPUs and memory.
- [[systems/kubernetes/scheduler|The Kubernetes scheduler]]: how a pod is assigned to a node.
- [[systems/scheduling/4-cluster-and-datacenter/stragglers-speculation-and-overload|Stragglers]]: when a second copy of a slow task shortens a job.

Five [[systems/scheduling/benchmarks/README|small Python simulators]] can be run and modified.
