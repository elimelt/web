---
title: Training Systems
category: Machine Learning Systems
tags:
  - distributed-training
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Notes on training large models across many GPUs: ways to divide a training step, the time and failures of long runs, runtime architectures, and fine-tuning with adapters and preference data."
authors:
  - elimelt
  - claude-opus-5-5
---

These notes cover the training of large models on many GPUs: how a step is divided, what the communication and failures cost, and how a trained model is fine-tuned.

## Dividing a training step

- [[ml/training-systems/parallelism|Parallelism in large-model training]]: five ways to divide a step, compared by the bytes that each sends and the time that GPUs wait. Start here.
- [[ml/training-systems/distributed/index|Distributed training]]: seven notes on the memory of a step, on how each kind of parallelism works internally, and on combining them.

## Long runs and failures

- [[ml/training-systems/distributed-training|Distributed training of large language models]]: where the 31 million GPU-hours of Llama 3.1 405B went, AllReduce, slow GPUs, checkpoint intervals, and an estimate of a run's length.
- [[ml/training-systems/distributed-ml-runtimes|Distributed machine learning runtime architecture]]: parameter servers and their alternatives, synchronous and asynchronous updates, late gradients, and recovery from a dead machine.

## Fine-tuning

- [[ml/training-systems/peft-and-preference-optimization|PEFT and preference optimization]]: LoRA, QLoRA and DPO, their memory use, and how DPO can make preferred answers less likely. It does not depend on the notes above.

## Related notes

- [[ml/gpu-programming/gpu-interconnects|GPU interconnects]]: the cost of the messages that GPUs exchange.
- [[ml/serving-systems/performance-modeling|Performance modeling]]: lower bounds on the time of a computation.
- [[ml/serving-systems/attention-kernels|Attention kernels]]: computing attention in pieces, which splitting a sequence relies on.
- [[ml/serving-systems/index|Serving systems]]: running the trained model.

The experiments ran on CPUs, with small models and at most six processes. Statements about GPUs are calculated or come from the sources cited.
