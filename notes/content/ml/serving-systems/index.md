---
title: Serving Systems
category: Machine Learning Systems
tags:
  - llm-inference
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: "Notes on serving large language models: the cost of a step, batching and scheduling, reuse of cached prompts, smaller weights, speculative decoding, and attention over long inputs."
---

These notes cover how language models are served. Most concern the two resources that limit a server, memory bandwidth and memory capacity.

## Cost of a model and of a step

- [[ml/serving-systems/transformers|Transformers]]: a Llama-style model's config, weights and KV cache (the keys and values stored for every token so far).
- [[ml/serving-systems/performance-modeling|Performance modeling]]: lower bounds on the time of a serving step.
- [[ml/serving-systems/roofline-reference|Roofline reference]]: the formulas alone.

<span id="many-requests-on-one-server"></span>

## Batching, memory and scheduling

- [[ml/serving-systems/batching|Batching]]: continuous batching and the limits on batch size.
- [[ml/serving-systems/memory-management|Memory management]]: allocating the KV cache when the length of an answer is unknown.
- [[systems/scheduling/5-ml-and-serving/request-scheduling-for-llm-serving|Request scheduling]]: request order, processing long prompts in pieces (chunked prefill), and latency metrics.

<span id="prompts-the-server-has-read-before"></span>

## Reusing the KV cache

The other five notes build on prefix caching.

- [[ml/serving-systems/prefix-caching|Prefix caching]]: which part of a cached prompt a new prompt can reuse.
- [[ml/serving-systems/cache-eviction|Cache eviction]]: LRU and other policies, compared on recorded requests.
- [[ml/serving-systems/cache-tiers|Cache tiers]]: loading keys and values from host memory or SSD, or recomputing them.
- [[ml/serving-systems/cache-transfer|Cache transfer]]: moving keys and values from a server that processes prompts (prefill) to one that generates the answers (decode).
- [[ml/serving-systems/cache-aware-routing|Cache-aware routing]]: choosing a server by cached prefix and queue length.
- [[ml/serving-systems/hybrid-model-caches|Hybrid model caches]]: reuse in models with recurrent or sliding-window layers.

<span id="fewer-bytes-fewer-steps"></span>

## Less work per token

- [[ml/serving-systems/quantization|Quantization]]: weights and activations in 8 or 4 bits.
- [[ml/serving-systems/sparsity-and-pruning|Sparsity and pruning]]: removing weights, compared with quantization.
- [[ml/serving-systems/speculative-decoding|Speculative decoding]]: several tokens per step, proposed by a small model and checked by the large one.
- [[ml/serving-systems/mixture-of-experts|Mixture of experts]]: uneven load across GPUs when each token uses only a few of a layer's sub-networks, the experts.

## Attention over long inputs

- [[ml/serving-systems/attention-kernels|Attention kernels]]: exact attention in pieces.
- [[ml/serving-systems/sparsity-notes|Sparse causal attention]]: methods that skip most attention scores.
- [[ml/serving-systems/inf-llm|InfLLM]]: inputs beyond the training length, read by looking up blocks of old keys and values.

## Constrained output and speech

- [[ml/serving-systems/structured-output|Structured output]]: token masks that keep the output within a grammar.
- [[ml/serving-systems/padded-encoder-decoder|Padded encoder-decoder models]]: cutting most of the padding that Whisper, a speech recognition model, encodes.

Training is covered in [[ml/training-systems/index|Training Systems]], and the hardware in [[ml/gpu-programming/index|GPU Programming]].
