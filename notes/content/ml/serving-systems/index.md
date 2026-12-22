---
title: Serving Systems
category: Machine Learning Systems
tags:
  - llm serving
  - inference
  - gpu
  - batching
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Index of the notes on serving trained models, large language models in particular, on GPUs, from bottleneck analysis to batching, memory management and model compression.
sources:
  - title: "LoRA: Low-Rank Adaptation of Large Language Models"
    url: https://arxiv.org/abs/2106.09685
    type: paper
  - title: "Megatron-LM: Training Multi-Billion Parameter Language Models Using Model Parallelism"
    url: https://arxiv.org/abs/1909.08053
    type: paper
  - title: CUDA C++ Programming Guide
    url: https://docs.nvidia.com/cuda/cuda-c-programming-guide/
    type: docs
---

Serving a trained model, a large language model in particular, means running fixed weights on GPU hardware under latency and throughput objectives. Each optimization moves execution time or memory from one place to another and can change which bottleneck binds. [[ml/gpu-programming/gpu-basics|GPU basics]] and [[ml/serving-systems/performance-modeling|performance modeling]] supply the hardware model and the bottleneck analysis that the later notes rely on.

[[ml/serving-systems/batching|Batching]] and [[ml/serving-systems/memory-management|memory management]] concern system design. [[ml/serving-systems/transformers|Transformers]], [[ml/serving-systems/speculative-decoding|speculative decoding]] and [[ml/serving-systems/mixture-of-experts|mixture of experts]] relate the systems work to model structure. [[ml/serving-systems/quantization|Quantization]] and [[ml/serving-systems/sparsity-and-pruning|sparsity and pruning]] shrink the model itself. GPU kernels and interconnects are in [[ml/gpu-programming/index|GPU programming]], and parallelism, distributed training and fine-tuning are in [[ml/training-systems/index|training systems]].

## Entry points

- Foundations: [[ml/serving-systems/performance-modeling|performance modeling]], [[ml/serving-systems/roofline-reference|roofline reference]], [[ml/serving-systems/transformers|transformers]]
- Scheduling and memory: [[ml/serving-systems/batching|batching]], [[ml/serving-systems/memory-management|memory management]], [[ml/serving-systems/attention-kernels|attention kernels]], [[ml/serving-systems/inf-llm|InfLLM]]
- Decoding and model structure: [[ml/serving-systems/speculative-decoding|speculative decoding]], [[ml/serving-systems/structured-output|structured output]], [[ml/serving-systems/mixture-of-experts|mixture of experts]]
- Model compression: [[ml/serving-systems/quantization|quantization]], [[ml/serving-systems/sparsity-and-pruning|sparsity and pruning]]
- Research notes: [[ml/serving-systems/padded-encoder-decoder|padded encoder-decoder pruning]], [[ml/serving-systems/sparsity-notes|sparse attention reading notes]]
- Related sections: [[ml/gpu-programming/index|GPU programming]], [[ml/training-systems/index|training systems]], [[systems/scheduling/5-ml-and-serving/request-scheduling-for-llm-serving|request scheduling for LLM serving]]
