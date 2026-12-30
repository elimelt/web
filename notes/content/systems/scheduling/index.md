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
description: Notes on who is served next when a CPU, a link, a cluster or a model server has more work than it can do, sorted by the question that brings you here.
---

More work is ready than can be served at once, whether the server is a CPU, a network link, a cluster or a GPU. Someone waits. These notes are about who that should be, and for how long.

If the subject is new to you, read [[systems/scheduling/0-foundations/littles-law-and-bottleneck-analysis|Little's law]] first, for what a system can carry at best, and then [[systems/scheduling/0-foundations/queueing-theory|queueing theory]], for why waits explode near full load. After those two, start from your own question.

## My requests are slow

- [[systems/scheduling/0-foundations/queueing-models-and-tail-latency|Queueing models and tail latency]]: which of several changes brings the slowest 1% down.
- [[systems/distributed-systems/scaling/load-balancing|Load balancing]]: which server a request should go to.
- [[systems/scheduling/4-cluster-and-datacenter/admission-control-backpressure-overload|Admission control]]: what to refuse, so that a service recovers after a spike.
- [[systems/scheduling/5-ml-and-serving/request-scheduling-for-llm-serving|Request scheduling for LLM serving]]: how an inference server fills each batch.

## Tasks share one processor

- [[systems/scheduling/1-single-resource/fifo-sjf-srpt-rr-and-mlfq|FIFO, SJF, SRPT, RR and MLFQ]]: jobs should finish early.
- [[systems/scheduling/1-single-resource/uniprocessor-scheduling|Uniprocessor scheduling]]: each task was promised a share.
- [[systems/scheduling/1-single-resource/real-time-scheduling-edf-and-rate-monotonic|EDF and rate monotonic]]: each task has a deadline.
- [[systems/operating-systems/kernels-and-processes/linux-scheduler-internals|Linux scheduler internals]]: what the kernel does. Read uniprocessor scheduling first.

## One program runs on many cores

- [[systems/scheduling/2-parallel-and-multiprocessor/multiprocessor-scheduling|Multiprocessor scheduling]]: why one busy thread can halve a parallel program's speed.
- [[systems/scheduling/2-parallel-and-multiprocessor/work-stealing-affinity-and-numa|Work stealing]]: how idle workers find something to do.
- [[systems/scheduling/2-parallel-and-multiprocessor/numa-aware-scheduling-and-locality|NUMA]]: when a thread should leave its memory behind.
- [[algorithms/graphs/DAGs|Directed acyclic graphs]]: how fast tasks that wait for each other can finish.

## Many users share a link or a cluster

- [[systems/scheduling/3-network-and-packet/fair-queueing-wfq-and-drr|Fair queueing]]: a fair share of a link, although packets differ in size.
- [[systems/scheduling/4-cluster-and-datacenter/cluster-scheduling-and-dominant-resource-fairness|Dominant resource fairness]]: a fair share when some need CPUs and others memory.
- [[systems/kubernetes/scheduler|The Kubernetes scheduler]]: how a pod gets its node.
- [[systems/scheduling/4-cluster-and-datacenter/stragglers-speculation-and-overload|Stragglers]]: when a slow task deserves a second copy.

Five [[systems/scheduling/benchmarks/README|small simulators]] are there to change and run.
