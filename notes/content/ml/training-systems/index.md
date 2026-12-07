---
title: Training Systems
category: Machine Learning Systems
tags:
  - distributed training
  - parallelism
  - fine-tuning
date: 2026-12-06
updated: 2026-12-07
status: evergreen
description: "Index of the notes on training and adapting large models: distributed training, data, tensor and pipeline parallelism, ML runtimes, and parameter-efficient fine-tuning."
---

For a large model, the parameters, gradients, optimizer state and activations of training exceed the memory of one GPU, so each training step is partitioned across many devices. Data parallelism replicates the model and splits the batch, tensor parallelism splits each layer's weight matrices, and pipeline parallelism splits the layers into stages. Sharded data parallelism, as in ZeRO and FSDP, partitions the replicated state across the data-parallel workers. Each strategy trades memory per device against communication volume.

[[ml/training-systems/distributed-training|Distributed training]] is the overview, from one synchronous step to the designs of GPipe, Megatron-LM, ZeRO and FSDP. [[ml/training-systems/parallelism|Parallelism]] treats the strategies quantitatively, with simulated pipeline schedules and sharding measured on four CPU processes. [[ml/training-systems/distributed-ml-runtimes|Distributed ML runtimes]] describes the runtime layer beneath the frameworks, and [[ml/training-systems/peft-and-preference-optimization|PEFT and preference optimization]] covers adapting a trained model. The collectives the strategies use are derived in [[ml/gpu-programming/gpu-interconnects|GPU interconnects]], and inference is in [[ml/serving-systems/index|serving systems]].

## Training at scale

- [[ml/training-systems/distributed-training|Distributed Training of Large Language Models]]: one synchronous training step, memory budgeting, GPipe, Megatron-LM, ZeRO and DeepSpeed, FSDP, overlap of communication with computation, throughput metrics, and fault tolerance.
- [[ml/training-systems/parallelism|Parallelism in LLM Serving Systems]]: data, tensor and pipeline parallelism, simulated GPipe, 1F1B and interleaved schedules with their bubbles and in-flight activations, activation memory under tensor and sequence parallelism, and ZeRO and FSDP sharding measured on four CPU processes.

## Runtimes

- [[ml/training-systems/distributed-ml-runtimes|Distributed Machine Learning Runtime Architecture]]: parameter servers, dataflow-graph runtimes with device placement, and collective-based runtimes, compared by communication pattern, staleness and fault recovery.

## Adaptation

- [[ml/training-systems/peft-and-preference-optimization|PEFT and Preference Optimization]]: supervised fine-tuning, RLHF and DPO, a worked memory comparison of full fine-tuning, LoRA and QLoRA, and serving many adapters.
