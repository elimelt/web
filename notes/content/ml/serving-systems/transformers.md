---
title: Transformer Architecture and Implementation
aliases:
  - llm-serving-systems/transformers
category: Machine Learning Systems
tags:
  - transformers
  - architecture
  - attention
  - gqa
  - kv-cache
  - flashattention
  - batching
  - prefill
  - decode
  - feedforward
  - normalization
  - machine-learning
date: 2025-05-25
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: The components of a Llama-style decoder-only transformer, from prefill and decode through attention with GQA, the FFN and normalization, and which of its operations are bound by compute, memory or network.
sources:
  - title: CSE 599K, LLM Serving Systems, University of Washington, Spring 2025 (lecture notes)
    type: lecture
  - title: Attention Is All You Need
    url: https://arxiv.org/abs/1706.03762
    type: paper
  - title: "Llama 2: Open Foundation and Fine-Tuned Chat Models"
    url: https://arxiv.org/abs/2307.09288
    type: paper
  - title: "GQA: Training Generalized Multi-Query Transformer Models from Multi-Head Checkpoints"
    url: https://arxiv.org/abs/2305.13245
    type: paper
  - title: "RoFormer: Enhanced Transformer with Rotary Position Embedding"
    url: https://arxiv.org/abs/2104.09864
    type: paper
  - title: "Megatron-LM: Training Multi-Billion Parameter Language Models Using Model Parallelism"
    url: https://arxiv.org/abs/1909.08053
    type: paper
  - title: The Llama 3 Herd of Models
    url: https://arxiv.org/abs/2407.21783
    type: paper
  - title: Reducing Activation Recomputation in Large Transformer Models
    url: https://arxiv.org/abs/2205.05198
    type: paper
---

A prefill step of a Llama-style model reads each weight once for an entire prompt, and a decode step reads every weight again to produce a single token per request. Both run the same stack of layers. A decoder-only transformer maps a token sequence to a next-token distribution at every position, and each of its layers combines causal self-attention and a feed-forward network, joined by residual connections and normalization.

The stack descends from the transformer of [Attention Is All You Need](https://arxiv.org/abs/1706.03762), an encoder-decoder with cross-attention. That model applied LayerNorm after each sublayer, used ReLU in the feed-forward network, and added fixed sinusoidal position encodings to the embeddings. Llama keeps the attention and residual structure and replaces the rest. It is decoder-only and applies RMSNorm before each sublayer. Its feed-forward network is gated (SwiGLU), and it encodes positions by rotating queries and keys (RoPE). Llama 2 34B and 70B, and the Llama 3 models, also replace multi-head attention with grouped-query attention.

For serving, each component matters through what it computes and whether its execution is bound by compute, memory or network. The lecture material follows CSE 599K "LLM Serving Systems" (University of Washington, Spring 2025), taught by Prof. Baris Kasikci with TA Kan Zhu.

## Prefill and decode

Inference has two phases with different performance characteristics. Prefill processes the whole prompt in one forward pass. Each weight read from memory is used for every prompt token, and the phase is compute bound for all but short prompts.

Decode generates one token per request per step. Besides the weights, each step reads the accumulated KV cache, and decode is memory bound until the batch holds a few hundred requests ([numbers below](#where-each-operation-binds)).

An iteration is one forward pass through all layers, producing one token per request in the batch (or, in prefill, processing the prompt).

## Components

### Layer structure

Each layer normalizes the input of each sublayer and adds the output back to that input (pre-normalization with residual connections):

$$h = x + \text{Attn}(\text{RMSNorm}(x))$$

$$y = h + \text{FFN}(\text{RMSNorm}(h))$$

The residual path preserves gradient flow in deep stacks. After the last layer, a final RMSNorm and the output head, a linear projection to vocabulary size, produce the logits from which the next token is sampled.

### Embedding layer

The embedding layer maps each token ID to a learned vector of model width (4096 in Llama 2 7B, 8192 in Llama 2 70B). It is a table lookup with one row per vocabulary entry (32,000 in Llama 2).

### Self-attention

$$\text{Attention}(Q, K, V) = \text{softmax}\left(\frac{QK^T}{\sqrt{d_k}}\right)V$$

from [Attention Is All You Need](https://arxiv.org/abs/1706.03762). Each query is compared with the keys of all positions, and the resulting weights mix the values. The factor $\sqrt{d_k}$ keeps dot products from growing with head dimension and saturating the softmax.

Decoder-only models use causal attention, in which each position attends only to itself and earlier positions. The mask sets future positions to $-\infty$ before the softmax. Since $\text{softmax}(x_i) \to 0$ as $x_i \to -\infty$, masked positions contribute nothing.

Multi-head attention splits the hidden dimension into heads that attend separately:

```python
#Original query tensor
q = [[1, 2, 3, 4, 5, 6],    # Token 1
     [7, 8, 9, 10, 11, 12]] # Token 2
#Shape: (seq_len, hidden_dim) = (2, 6)

#Separated into heads
sub_q = [[[1, 2, 3],    # Head 1 for Token 1
          [4, 5, 6]],   # Head 2 for Token 1
         [[7, 8, 9],    # Head 1 for Token 2
          [10, 11, 12]]] # Head 2 for Token 2
#Shape: (seq_len, num_heads, head_dim) = (2, 2, 3)
```

In [grouped-query attention](https://arxiv.org/abs/2305.13245) (GQA), several query heads share one key/value head. Llama 2 70B has 64 query heads and 8 KV heads, a group size of 8. Ainslie et al. report quality close to multi-head attention. The KV cache shrinks by the group size, permitting a larger batch.

### Feed-forward network

The Llama FFN uses a gated design with three projections. Gate and up projections expand the hidden dimension. The gate passes through SiLU and multiplies the up path elementwise (SwiGLU), and the down projection returns to model width:

$$\text{FFN}(x) = W_{down}\left(\text{SiLU}(W_{gate}\,x) \odot W_{up}\,x\right)$$

### Normalization

Llama replaces LayerNorm with RMSNorm, which omits the mean subtraction:

$$\text{RMSNorm}(x) = \frac{x}{\sqrt{\frac{1}{n}\sum_{i=1}^n x_i^2 + \epsilon}} \odot g$$

with $\epsilon$ a small stability constant and $g$ a learned per-dimension scale.

### Rotary positional encoding

RoPE ([RoFormer](https://arxiv.org/abs/2104.09864)) rotates query and key vectors by angles proportional to position, so the score between positions $m$ and $n$ depends on position only through $m - n$. A key is rotated once, before it is written to the KV cache, and is reused unchanged afterward.

### Softmax in practice

$$\text{softmax}(x_i) = \frac{e^{x_i}}{\sum_j e^{x_j}}$$

Implementations subtract the row maximum before exponentiating to avoid overflow, which leaves the output unchanged. The online version of this computation is the core of FlashAttention (see [[ml/serving-systems/attention-kernels|Attention Kernels]]).

## KV cache

During decode, each new token attends to every previous position's keys and values. Without a cache, step $t$ would recompute the K and V projections of all $t$ earlier tokens in every layer, $O(n^2)$ projections over $n$ tokens instead of $O(n)$. K and V are therefore cached as they are produced. The cache is per request and per layer, and it grows linearly with sequence length.

Llama 2 7B (32 layers, width 4096, multi-head attention) stores $2 \times 32 \times 4096 \times 2 = 524{,}288$ bytes, 512 KiB, per token in FP16. A 4,096-token request holds 2 GiB, and seven such requests (15.0 GB) exceed the 13.5 GB of weights. GQA with group size 4, as in Llama 3 8B, cuts the per-token figure to 128 KiB. Cache sizing and allocation are treated in [[ml/serving-systems/memory-management|Memory Management]].

## Multi-GPU execution

Tensor parallelism splits the weight matrices across GPUs ([Megatron-LM](https://arxiv.org/abs/1909.08053), Section 3; details in [[ml/training-systems/parallelism|Parallelism]]). The Q, K, V, gate and up projections are split by columns, so each GPU computes a subset of the heads or FFN units. The attention output and FFN down projections are split by rows, so each GPU produces a partial sum. One AllReduce after each sums them, two per layer in the forward pass. With [sequence parallelism](https://arxiv.org/abs/2205.05198), each AllReduce becomes a ReduceScatter and a later AllGather that send the same bytes.

## Where each operation binds

A matmul against a weight matrix performs 2 FLOPs per weight for each token in the batch. With 2-byte weights its arithmetic intensity is about $B$ FLOP/byte for $B$ tokens. An H100 SXM (989 TFLOPS dense BF16, 3.35 TB/s) needs about 295 FLOP/byte to be compute bound ([[ml/serving-systems/performance-modeling|Performance Modeling]]).

The dense projections are compute bound in prefill, where $B$ counts every prompt token in the batch. In decode $B$ is the number of running requests, and below about 295 the projections are bound by weight reads. Decoding a single request on Llama 2 7B reads 13.5 GB of weights per token, which takes at least 4.0 ms at 3.35 TB/s.

Decode attention is memory bound at every batch size. Each request reads its own KV cache, so its intensity is the GQA group size (1 for multi-head attention, 8 for Llama 2 70B), independent of $B$. Prefill attention reuses each key across all prompt queries and is compute bound for long prompts. The tensor-parallel collectives are network bound.

Prefill and decode therefore call for different batching ([[ml/serving-systems/batching|Batching]]) and different hardware ratios.

## Related notes

- [[ml/serving-systems/memory-management|Memory Management]]
- [[ml/serving-systems/batching|Batching]]
- [[ml/training-systems/parallelism|Parallelism]]
- [[ml/serving-systems/performance-modeling|Performance Modeling]]
- [[ml/serving-systems/speculative-decoding|Speculative Decoding]]
- [[ml/serving-systems/quantization|Quantization]]
