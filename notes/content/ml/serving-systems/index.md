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
description: "What happens to a prompt between its arrival at a language model server and the last word of the answer, in the order in which it happens, with a note for each place where time or memory is lost."
---

A language model server reads a prompt once and then writes the answer one token at a time. Most of these notes are about one of two shortages, the time to read numbers from memory and the room to keep them.

**Start here.** [[ml/serving-systems/transformers|What a Llama-style model computes and what it costs]] reads a model's config line by line. [[ml/serving-systems/performance-modeling|Performance Modeling]] finds the least time a step can take. The [[ml/serving-systems/roofline-reference|Roofline Reference]] has the formulas alone.

## Many requests on one server

1. [[ml/serving-systems/batching|Batching]]: why requests should come and go one by one, and how many to run at once.
2. [[ml/serving-systems/memory-management|Memory Management]]: how much room to give an answer nobody has written yet.
3. [[systems/scheduling/5-ml-and-serving/request-scheduling-for-llm-serving|Request Scheduling]]: who goes first when they can't all run, and why cutting long prompts helps more than a clever order.

## Prompts the server has read before

[[ml/serving-systems/prefix-caching|Prefix caching]] is the first of six. After it, take them in any order.

- [[ml/serving-systems/cache-eviction|What to drop when the cache is full]]
- [[ml/serving-systems/cache-tiers|Load it or compute it again]], when it was moved to slower memory
- [[ml/serving-systems/cache-transfer|Moving a prompt's cache to another server]]
- [[ml/serving-systems/cache-aware-routing|Which server gets the prompt]]
- [[ml/serving-systems/hybrid-model-caches|Models that can't resume just anywhere]], with recurrent or sliding-window layers

## Fewer bytes, fewer steps

- **Smaller weights:** [[ml/serving-systems/quantization|Quantization]] first. [[ml/serving-systems/sparsity-and-pruning|Sparsity and Pruning]] shows why rounding usually beats removing.
- **Several tokens per step:** [[ml/serving-systems/speculative-decoding|Speculative Decoding]] checks a small model's guesses.
- **Only part of the model:** [[ml/serving-systems/mixture-of-experts|Mixture of experts]] waits for the expert picked most.
- **Only valid tokens:** [[ml/serving-systems/structured-output|Structured Output]] holds the answer to a grammar.
- **Attention over long texts:** [[ml/serving-systems/attention-kernels|Attention Kernels]] computes it exactly, in pieces. [[ml/serving-systems/sparsity-notes|Sparse causal attention]] skips most of it, and [[ml/serving-systems/inf-llm|InfLLM]] looks up old text when it's needed.
- **Speech:** [[ml/serving-systems/padded-encoder-decoder|Accelerating Padded Encoder-Decoder Models]] stops Whisper from computing silence.

How the model was made is in [[ml/training-systems/index|Training Systems]], and the hardware in [[ml/gpu-programming/index|GPU Programming]].
