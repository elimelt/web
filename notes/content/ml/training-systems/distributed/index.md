---
title: "Distributed Training, One Cut at a Time"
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

These seven notes cover the ways to divide one training step among GPUs. Read the note on memory first. The next five can be read in any order, and the last draws on all of them.

| Problem | Note | Topics |
| --- | --- | --- |
| Memory runs out, and halving the batch does not help | [[ml/training-systems/distributed/memory-of-a-training-step\|Memory in a training step]] | when a step needs the most memory, and how to reduce it |
| Several GPUs train a different model than one would, or wait for the network | [[ml/training-systems/distributed/data-parallelism\|Data parallelism and DDP]] | correct gradient averaging, and the tokens each GPU needs |
| Every GPU stores the same weights and optimizer state | [[ml/training-systems/distributed/zero-and-fsdp\|ZeRO and FSDP]] | when each layer's weights are gathered and dropped |
| One layer is too large or too slow for a GPU | [[ml/training-systems/distributed/tensor-and-sequence-parallelism\|Tensor and sequence parallelism]] | splitting a layer's matrices, and the messages this requires |
| One sequence is too long for a GPU | [[ml/training-systems/distributed/context-parallelism\|Context parallelism]] | assigning tokens so that every GPU has equal work |
| The stages of a pipeline are idle | [[ml/training-systems/distributed/pipeline-schedules\|Pipeline schedules]] | schedules after 1F1B, and the least idle time possible |
| Several of these occur together | [[ml/training-systems/distributed/composing-parallelism\|Composing parallelism]] | dividing a cluster, and the accuracy of the calculation |

[[ml/training-systems/parallelism|Parallelism in large-model training]] compares the methods and helps to choose one. It also explains GPipe, 1F1B and the stages of ZeRO, on which two of these notes build. [[ml/training-systems/distributed-training|Distributed training of large language models]] covers a whole run, including failures.

No GPU was used. The first note recorded one CPU process, and the others ran four to check gradients, bytes sent or the order of the work. Figures for GPUs and clusters are calculated or come from the sources cited.
