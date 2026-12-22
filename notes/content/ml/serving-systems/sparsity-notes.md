---
title: Faster Causal Self Attention
aliases:
  - systems-research/sparsity-notes
  - systems/research/sparsity-notes
category: Machine Learning Systems
tags:
  - machine-learning
  - attention
  - attention-mechanism
  - transformer
  - flashattention
  - sparse-attention
date: 2025-01-14
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: needs-review
description: Reading notes on three sparse attention papers, SCFA, SparseK and MoA, on how each chooses which query-key scores to compute and what each reports.
sources:
  - title: Faster Causal Attention Over Large Sequences Through Sparse Flash Attention
    url: https://arxiv.org/abs/2306.01160
    type: paper
  - title: "Sparser is Faster and Less is More: Efficient Sparse Attention for Long-Range Transformers"
    url: https://arxiv.org/abs/2406.16747
    type: paper
  - title: "MoA: Mixture of Sparse Attention for Automatic Large Language Model Compression"
    url: https://arxiv.org/abs/2406.14909
    type: paper
---

Causal self-attention over a sequence of length $n$ computes a score for every query and every earlier key, about $n^2/2$ scores per head per layer, so its time is quadratic in $n$. Sparse attention computes only a subset of these scores. The subset can be chosen at run time from the input, by a network trained to select keys, or offline as a fixed pattern for each head of a trained model.

## Sparse Causal Flash Attention (SCFA)

[Pagliardini et al. (2023)](https://arxiv.org/abs/2306.01160) (NeurIPS 2023) extend the [[ml/serving-systems/attention-kernels#flashattention-tiling-for-hbm-traffic|FlashAttention]] kernel to patterns that change with the input. FlashAttention handles causality with a triangular mask over its tiles. SCFA instead gathers the participating queries and keys into smaller dense tensors and stores the original position of each in an index tensor. The kernel compares indices to decide which tiles to skip and which entries to mask.

Suppose a head keeps queries at positions 3, 5, 7 and keys at 0, 3, 4, 7. The compacted score matrix is $3 \times 4$, and the query from position 5 may attend to the keys at 0, 3 and 4. The allowed entries no longer form a lower triangle, so the mask comes from the stored indices.

The paper builds query/key dropping and hash-based attention on the kernel.

- **Query/key dropping** removes individual queries and keys (rows and columns of the score matrix) per head, at random in the paper.
- **Hash-based attention** buckets queries and keys by locality-sensitive hashing and computes scores only within a bucket. Every causal same-bucket pair is computed. [Reformer](https://arxiv.org/abs/2001.04451) instead splits the sorted sequence into fixed-size chunks and misses a growing fraction of collisions as $n$ grows.

The abstract reports 2.0x and 3.3x faster training at 8,192 and 16,384 tokens with no loss in perplexity, for a 122M-parameter model. The hash-attention runs in the body give 1.8x and 2.3x per iteration with 16 buckets. Sorting and gathering add overhead linear in $n$, which limits the gain on short sequences, and the speedup grows with length.

## SparseK Attention

[Lou et al. (2024)](https://arxiv.org/abs/2406.16747) let each query attend to $k$ selected earlier key-value pairs plus a sliding window of the last $w$ tokens. A scoring network, a linear map of each token's hidden state, gives every key-value pair one score that does not depend on the query. Selection therefore does not require computing $QK^\top$.

The SparseK operator projects the score vector $z$ onto $\{m \in [0,1]^n : \sum_i m_i = k\}$. Its solution is $m_i = \max(\min(z_i - \tau, 1), 0)$, with $\tau$ set so the entries sum to $k$. This is a differentiable soft top-$k$ mask that generalizes sparsemax ($k = 1$), so the scorer trains end to end.

Attention then costs $O(n(k + w))$. At $n = 8{,}192$ with $k = w = 512$, causal attention computes about 33.6 million scores per head per layer and SparseK at most 8.4 million, a factor of 4. The factor is about $n / (2(k + w))$, so it doubles with $n$. A key that has left the window unselected is never needed again, so during generation the KV cache holds at most $k + w$ entries.

Pretrained models can be converted by fine-tuning. SparseK outperforms the other efficient-attention baselines tested but stays below full attention. On LongBench with TinyLlama at 8,192 tokens it averages 19.90, compared with 21.42 for full attention. Its tests stop at 1.1B parameters and 16k tokens, and the kernel is slower than FlashAttention-2 on short inputs.

## MoA (Mixture of Sparse Attention)

[Fu et al. (2024)](https://arxiv.org/abs/2406.14909) observe that methods such as StreamingLLM give every head the same sliding window, although heads in a trained model attend over different ranges. A fixed window also cannot extend the effective context length (the longest input at which retrieval accuracy stays above 90%).

MoA keeps the sliding window, with the first 64 tokens always visible as an attention sink. It gives each head $h$ its own span $S_h = \alpha_h + \beta_h N$ for input length $N$, with $\alpha_h, \beta_h$ from a small discrete set. Some heads keep a fixed local window while others widen with the input. The spans are chosen as follows.

1. Estimate the effect on the loss of masking each attention value with a first-order Taylor approximation, averaged per head and input length.
2. Compute these estimates on long documents (MultiNews) paired with summaries generated by the dense model itself, so the profile reflects how that model uses its context. In the ablation this beats human-written summaries (retrieval 0.95 compared with 0.87) and a general corpus (0.25).
3. Solve a mixed-integer program for the per-head rules that minimize the estimated loss under a density budget.

The pattern is static and needs no retraining. On Vicuna and Llama 3 the paper reports 3.9x longer effective context than a uniform window of the same average span. The maximum relative drop on two long-context benchmarks is 5%, where uniform baselines drop 9-36%, and decode throughput is 6.6-8.2x that of FlashAttention-2 at 50% density. Quality degrades at very low density.

## Related notes

- [[ml/serving-systems/memory-management|Memory Management in LLM Serving Systems]]
- [[ml/serving-systems/sparsity-and-pruning|Sparsity and Pruning in LLM Serving Systems]]
- [[ml/serving-systems/inf-llm|InfLLM: Training-Free Long-Context Extrapolation for LLMs]]
- [[ml/serving-systems/transformers|Transformer Architecture and Implementation]]
- [[ml/deep-learning/decoder-only-transformers|Decoder-Only Transformers]]
- [[ml/deep-learning/encoder-decoder-transformers|Encoder-Decoder Transformers]]
- [[ml/serving-systems/padded-encoder-decoder|Accelerating Padded Encoder-Decoder Transformer Models]]
