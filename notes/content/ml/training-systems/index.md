---
title: Training Systems
category: Machine Learning Systems
tags:
  - distributed-training
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Which note answers which question about training a large model: how to divide a step among GPUs, where the GPU-hours go, what a slow or dead machine costs, and how to adapt a model without keeping a second copy."
authors:
  - elimelt
  - claude-opus-5-5
---

Training a large model takes many GPUs that all wait for one another. These notes ask what to divide among them, what the waiting costs, and what it takes to change the model afterwards.

**How can one training step be divided?** Start with [[ml/training-systems/parallelism|Parallelism in Large-Model Training]]. It names five things to cut and compares what each cut sends with how long a GPU waits for it.

**I've chosen a cut. How does it work inside?** [[ml/training-systems/distributed/index|Distributed Training, One Cut at a Time]] has a note for each, sorted by what goes wrong.

**Where do the GPU-hours of a long run go?** [[ml/training-systems/distributed-training|Distributed Training of Large Language Models]] accounts for Llama 3.1 405B's 31 million. You can work out how often to save a checkpoint and how long a run of your own would take.

**What if one machine is slow, or dies?** That depends on where the weights are kept. [[ml/training-systems/distributed-ml-runtimes|Distributed Machine Learning Runtime Architecture]] compares the designs, and shows when a late gradient is better than waiting.

**How do I teach a trained model something new without storing a second one?** With an adapter that can be switched off. [[ml/training-systems/peft-and-preference-optimization|PEFT and Preference Optimization]] counts the memory that saves, and shows what DPO's training loss hides. It needs none of the notes above.

Three notes elsewhere help. [[ml/gpu-programming/gpu-interconnects|GPU Interconnects]] explains what the messages cost, [[ml/serving-systems/performance-modeling|Performance Modeling]] how to find the least time a computation can take, and [[ml/serving-systems/attention-kernels|Attention Kernels]] why attention can be computed in pieces, which splitting a sequence relies on. Running the finished model is the subject of [[ml/serving-systems/index|Serving Systems]].

The experiments ran on CPUs, with small models and at most six processes. What is said about GPUs is calculated or comes from the sources cited.
