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
description: "Seven notes on training one model across many GPUs, listed by what goes wrong: memory runs out, copies wait for the network, a layer or a sequence is too big, a pipeline stands idle."
---

Seven notes on training one model across many GPUs. Each starts from something that goes wrong.

| What goes wrong | Read | Afterwards you can |
| --- | --- | --- |
| Memory runs out, and halving the batch doesn't help | [[ml/training-systems/distributed/memory-of-a-training-step\|Memory in a Training Step]] | find the fullest moment of a step and choose what to empty |
| More GPUs give a different model, or wait for the network | [[ml/training-systems/distributed/data-parallelism\|Data Parallelism and DDP]] | average gradients correctly and say how many tokens each GPU needs |
| Every GPU stores the same weights and optimizer state | [[ml/training-systems/distributed/zero-and-fsdp\|ZeRO and FSDP Internals]] | decide when to gather each layer and when to drop it |
| One layer is too big, or too slow | [[ml/training-systems/distributed/tensor-and-sequence-parallelism\|Tensor and Sequence Parallelism]] | split its matrices and tell where a message is needed |
| One sequence is too long | [[ml/training-systems/distributed/context-parallelism\|Context Parallelism for Long Sequences]] | deal out the tokens so that every GPU has equal work |
| The stages of a pipeline stand idle | [[ml/training-systems/distributed/pipeline-schedules\|Pipeline Schedules Beyond 1F1B]] | order the jobs, and work out how much time there is to win |
| Several of these at once | [[ml/training-systems/distributed/composing-parallelism\|Composing Parallelism]] | divide a cluster, and know how far to trust the calculation |

Start with memory. The next five can be read in any order, and the last one draws on all of them.

If you haven't chosen a cut yet, [[ml/training-systems/parallelism|Parallelism in Large-Model Training]] compares them. It also explains GPipe, 1F1B and the stages of ZeRO, which two of the notes above build on. [[ml/training-systems/distributed-training|Distributed Training of Large Language Models]] follows a whole run, failures included.

No GPU was used. The first note recorded one CPU process, and the others ran four to check gradients, bytes sent or the order of the work. Figures for GPUs and clusters are calculated or come from the sources cited.
