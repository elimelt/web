---
title: Training Systems
category: Machine Learning Systems
tags:
  - distributed training
  - parallelism
  - fine-tuning
date: 2026-12-06
status: evergreen
description: "Index of the notes on training and adapting large models: distributed training, data, tensor and pipeline parallelism, ML runtimes, and parameter-efficient fine-tuning."
---

A large model does not fit in, or train fast enough on, one GPU, so its parameters, activations and data are split across many. These notes cover how one training step runs across a cluster, the parallelism strategies and their memory and communication costs, the runtimes that frameworks are built on, and how a trained model is adapted with fine-tuning and preference optimization. Inference is in [[ml/serving-systems/index|serving systems]].

## Reading order

1. [[ml/training-systems/distributed-training|Distributed Training of Large Language Models]]
2. [[ml/training-systems/parallelism|Parallelism in LLM Serving Systems]]
3. [[ml/training-systems/distributed-ml-runtimes|Distributed Machine Learning Runtime Architecture]]
4. [[ml/training-systems/peft-and-preference-optimization|PEFT and Preference Optimization]]
