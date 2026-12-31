---
title: Training Systems
category: Machine Learning Systems
tags:
  - distributed-training
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Notes on training large models across many GPUs: ways to divide a training step, long runs and their failures, runtime architectures, and fine-tuning with adapters and preference data."
authors:
  - elimelt
  - claude-opus-5-5
---

These notes cover how one training step is divided among many GPUs, how much time communication and failures take, and how a trained model is fine-tuned.

## Dividing a training step

- [[ml/training-systems/parallelism|Parallelism in large-model training]]: five ways to divide a step, compared by the bytes sent and the time GPUs wait. Start here.
- [[ml/training-systems/distributed/index|Distributed training]]: seven notes on the memory of a step, each kind of parallelism, and combining them.
- [[ml/training-systems/mixed-precision|Mixed-precision training]]: which tensors are stored in 16 bits, why the weights keep an FP32 copy, and loss scaling.

## Long runs and failures

- [[ml/training-systems/distributed-training|Distributed training of large language models]]: how the 31 million GPU-hours of Llama 3.1 405B were spent, summing gradients across GPUs (AllReduce), slow GPUs, checkpoint intervals, and estimating a run's length.
- [[ml/training-systems/distributed-ml-runtimes|Distributed machine learning runtime architecture]]: parameter servers and their alternatives, synchronous and asynchronous updates, late gradients, and recovery from a machine failure.

## Fine-tuning

- [[ml/training-systems/peft-and-preference-optimization|PEFT and preference optimization]]: parameter-efficient fine-tuning (PEFT) with small adapters (LoRA and QLoRA), training on pairs of preferred and rejected answers (DPO), their memory use, and how DPO can make preferred answers less likely.

## Related notes

- [[ml/gpu-programming/gpu-interconnects|GPU interconnects]]: the cost of the messages that GPUs exchange.
- [[ml/serving-systems/performance-modeling|Performance modeling]]: lower bounds on the time of a computation.
- [[ml/serving-systems/attention-kernels|Attention kernels]]: computing attention in pieces, as when a sequence is split over GPUs.
- [[ml/serving-systems/index|Serving systems]]: running the trained model.

The experiments ran on CPUs, with small models and at most six processes. Statements about GPUs are calculated or come from the sources cited.
