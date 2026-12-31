---
title: Dividing Distributed Training among GPUs
category: Machine Learning Systems
tags:
  - distributed-training
date: 2026-12-15
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: "Seven notes on training one model across many GPUs: memory of a training step, data parallelism, ZeRO and FSDP, tensor, sequence, context and pipeline parallelism, and how to combine them."
---

These seven notes cover ways to divide a training step among GPUs. The note on memory comes first and the one on composing last; the others can be read in any order.

| Problem | Note | Topics |
| --- | --- | --- |
| Memory runs out, and halving the batch does not help | [[ml/training-systems/distributed/memory-of-a-training-step\|Memory in a training step]] | when a step needs the most memory, and how to reduce it |
| Several GPUs give a different model than one GPU, or wait for the network | [[ml/training-systems/distributed/data-parallelism\|Data parallelism and DDP]] | correct gradient averaging, and the tokens per GPU that avoid waiting |
| Every GPU stores the same weights and optimizer state | [[ml/training-systems/distributed/zero-and-fsdp\|ZeRO and FSDP]] | when to gather and drop each layer's weights |
| One layer is too large or too slow for a GPU | [[ml/training-systems/distributed/tensor-and-sequence-parallelism\|Tensor and sequence parallelism]] | splitting a layer's matrices, and the messages required |
| One sequence is too long for a GPU | [[ml/training-systems/distributed/context-parallelism\|Context parallelism]] | giving every GPU equal work |
| The stages of a pipeline are idle | [[ml/training-systems/distributed/pipeline-schedules\|Pipeline schedules]] | schedules after 1F1B (one forward, one backward), and the least idle time possible |
| Several of these at once | [[ml/training-systems/distributed/composing-parallelism\|Composing parallelism]] | dividing a cluster, and the errors of speed estimates |

[[ml/training-systems/parallelism|Parallelism in large-model training]] compares the methods. It also explains GPipe, 1F1B and the stages of ZeRO, on which two of these notes build. [[ml/training-systems/distributed-training|Distributed training of large language models]] covers a whole run, including failures.

No GPU was used. The measurements ran on one CPU process for the first note and four for the others. Figures for GPUs and clusters are calculated or come from the sources cited.
