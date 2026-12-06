---
title: "InfLLM: Training-Free Long-Context Extrapolation for LLMs with an Efficient Context Memory"
aliases:
  - llm-serving-systems/inf-llm
category: Machine Learning Systems
tags:
  - llm
  - paper-notes
  - long-context
  - memory
  - lru
  - machine-learning
date: 2025-04-14
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: InfLLM extends short-context LLMs to very long sequences without training by adding a block-level KV memory, offloaded to CPU and retrieved per attention step, to sliding window attention.
sources:
  - title: "InfLLM: Training-Free Long-Context Extrapolation for LLMs with an Efficient Context Memory"
    url: https://arxiv.org/abs/2402.04617
    type: paper
  - title: InfLLM reference implementation (thunlp)
    url: https://github.com/thunlp/InfLLM
    type: code
---

InfLLM (Xiao et al., NeurIPS 2024) extends LLMs pre-trained on short contexts to very long sequences without additional training. Each attention step reads a fixed-size context: a few initial tokens, a sliding window of recent tokens, and a few blocks of older key-value (KV) vectors retrieved from an external context memory. Older KV vectors are kept, mostly in CPU memory.

## Citation

- [InfLLM: Training-Free Long-Context Extrapolation for LLMs with an Efficient Context Memory](https://arxiv.org/abs/2402.04617) (Xiao et al., NeurIPS 2024). A copy (arXiv v2) is at [papers/inf-llm.pdf](./papers/inf-llm.pdf); the reference implementation is [thunlp/InfLLM](https://github.com/thunlp/InfLLM).

## Problem

The paper's base models, Mistral-7B-Instruct-v0.2 and Llama-3-8B-Instruct, were pre-trained on at most 32K and 8K tokens. The paper attributes their failure on longer inputs to two causes: relative positions beyond the training length are out of distribution, and attention over a very long input is distracted by many irrelevant tokens. Continual pre-training on longer sequences is costly and can degrade short-context performance. Sliding window methods such as [StreamingLLM](https://arxiv.org/abs/2309.17453) and LM-Infinite keep positions in range by discarding distant tokens, which loses any dependency longer than the window.

## Main idea

InfLLM keeps the sliding window and adds a memory for the tokens it evicts. The design rests on attention sparsity: a query places most of its weight on a small fraction of keys ([H2O](https://arxiv.org/abs/2306.14048)), so attending to a few retrieved blocks loses little, and omitting the rest removes the distraction.

## Mechanism

For each step the past KV vectors divide into initial tokens $I$, evicted tokens $E$ and local tokens $L$, ordered from oldest to newest. The current tokens $X$ (512 per chunk in prefill, one in decoding) attend over $\mathrm{Concat}(I, f(X, E), L)$ and themselves, where $f$ is the memory lookup.

- **Memory units.** $E$ is split into contiguous blocks of 128 tokens. Each block is represented by its 4 tokens with the highest representative score $r_m = \frac{1}{l_L}\sum_{j=1}^{l_L} q_{m+j} \cdot k_m$, the mean attention logit that token $m$ receives from the next $l_L$ queries. No parameters are added or trained.
- **Lookup.** The relevance of block $B$ is $\sum_{i}\sum_{j} q_i \cdot \hat k^B_j$, summed over current queries $q_i$ and representative keys $\hat k^B_j$. The top blocks are loaded: 96 per step for Mistral and 32 for Llama-3.
- **Positions.** Every token in a retrieved block is placed at the same relative distance from the current tokens, the window size $l_L$, so relative positions stay within the range seen in training. Order within memory survives only implicitly in the causal encoding of the KV vectors; InfLLM still returned two passkeys in order on all 50 test inputs of 64K tokens.
- **Offloading.** Memory units live in CPU memory; representative keys stay on GPU for scoring. A fixed-size GPU cache holds recently used units. The paper calls the policy LRU, but the eviction score is a decayed sum of attention, $s_b \leftarrow d\, s_b + a_b$ with $d = 0.1$, where $a_b$ is the attention the block received this step, and the lowest-scoring units are offloaded. Its miss rate on a GovReport sample is a few percent, below FIFO and random eviction.

```mermaid
flowchart LR
    Q["current tokens"] --> INIT["initial tokens<br/>(128, on GPU)"]
    Q --> LW["local window KV<br/>(4K, on GPU)"]
    Q --> SCORE["relevance score against<br/>representative keys (on GPU)"]
    SCORE -->|"top-k blocks"| CACHE["GPU block cache"]
    CACHE -.->|"on miss, load block"| CPU["CPU context memory<br/>(all evicted KV blocks)"]
    INIT --> ATT["attention over initial tokens,<br/>retrieved blocks and window"]
    LW --> ATT
    CACHE --> ATT
```

At the paper's Mistral settings, with 128 initial tokens, a 4,096-token window and 96 blocks of 128, each step attends over $128 + 96 \times 128 + 4{,}096 = 16{,}512$ keys. A 128,000-token input leaves 123,776 tokens (967 blocks) in memory, so scoring reads 3,868 representative keys instead of 123,776 keys. The full history does not shrink: Mistral-7B and Llama-3-8B each store $2 \times 32 \text{ layers} \times 8 \text{ KV heads} \times 128 \times 2$ bytes $= 128$ KiB of fp16 KV per token, so 1,024K tokens occupy 128 GiB of host memory.

> [!tip] Relation to KV offloading
> The block cache is the offloading pattern from [[ml/serving-systems/memory-management|Memory Management]] applied at attention time. The full KV history is stored in CPU memory, which costs less per byte, a GPU cache keeps frequently attended blocks resident, and relevance scoring determines which blocks are loaded. InfLLM adds retrieval to bound how much of that history any single attention step reads.

## Evidence

The main benchmark, ∞-Bench, has inputs averaging 145.1K tokens.

- With Mistral, InfLLM averages 57.7 against 44.8 for SelfExtend, 44.3 for NTK-aware RoPE scaling and 21.5 for StreamingLLM.
- With Llama-3 it averages 45.0 against 38.0 for SelfExtend, comparable on average to Llama-3-8B-Instruct-Gradient-1048k, a version continually trained to 1M tokens. It scores higher on QA, summarization and Math.Find and lower on key-value retrieval (5.0 against 23.2) and multiple choice, using 26.3 GB of GPU memory against 76.6 GB and 34% less time.
- On passkey retrieval with Mistral, accuracy stays at 100% from 32K to 1,024K tokens, while LM-Infinite declines as length grows.
- On the three retrieval tasks it outperforms RAG with a trained retriever (E5-Mistral-7B).

## Assumptions and limits

The GPU savings move the KV history to host memory, which the paper lists as a limitation to address with KV quantization. Retrieving more blocks raises both transfer and attention time. Block size is fixed, while the best size varies by task.

Retrieval quality depends on the base model, whose own queries and keys it uses. Key-value retrieval reaches 96.8 with Mistral but 5.0 with Llama-3, and with Vicuna (4K training length) InfLLM does not improve key-value retrieval or Math.Find, which the authors attribute to weaker noise filtering in its hidden states.

## Open questions

How much would a trained block encoder or content-dependent segmentation improve retrieval, both named as future work? It is also open how block selection by representative tokens compares with bound-based page selection such as Quest (see [[ml/serving-systems/sparsity-and-pruning#KV cache sparsity|KV cache sparsity]]), and whether it composes with KV quantization.

## Related notes

- [[ml/serving-systems/memory-management|Memory Management in LLM Serving Systems]]
- [[ml/serving-systems/sparsity-and-pruning|Sparsity and Pruning]]
- [[ml/serving-systems/sparsity-notes|Faster Causal Self Attention]]
- [[ml/nlp/prompting|Prompting Language Models]]
