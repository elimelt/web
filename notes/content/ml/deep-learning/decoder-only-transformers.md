---
title: Decoder-Only Transformers
aliases:
  - /ml/deep-learning/decoder-only-transformer-on-wikitext-2
  - /deep-learning/decoder-only-transformer-on-wikitext-2
category: Deep Learning
tags:
  - deep learning
  - transformers
  - attention
  - self-attention
  - autoregressive models
  - pytorch
date: 2026-07-31
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: The decoder-only transformer from the modeling side, covering causal self-attention, block structure, the architectural choices of GPT-2, and implementations in NumPy and PyTorch with einops.
sources:
  - title: Vaswani et al. (2017), Attention Is All You Need
    url: https://arxiv.org/abs/1706.03762
    type: paper
  - title: Radford et al. (2019), Language Models are Unsupervised Multitask Learners
    url: https://cdn.openai.com/better-language-models/language_models_are_unsupervised_multitask_learners.pdf
    type: paper
  - title: Radford et al. (2018), Improving Language Understanding by Generative Pre-Training
    url: https://cdn.openai.com/research-covers/language-unsupervised/language_understanding_paper.pdf
    type: paper
  - title: openai/gpt-2 repository
    url: https://github.com/openai/gpt-2
    type: code
  - title: Haviv et al. (2022), Transformer Language Models without Positional Encodings Still Learn Positional Information
    url: https://arxiv.org/abs/2203.16634
    type: paper
  - title: einops
    url: https://einops.rocks/
    type: docs
---

A decoder-only transformer is an autoregressive sequence model built from a stack of residual blocks, each applying causal (masked) multi-head self-attention and a position-wise MLP, that predicts each token from the tokens before it.

It is the architecture of GPT-style language models. [[ml/serving-systems/transformers|Transformer Architecture and Implementation]] treats the same model from a systems perspective.

## From the Original Transformer to GPT-Style Models

The original transformer is an encoder-decoder model for translation. Decoder-only models keep the decoder's masked self-attention and next-token objective, and drop the encoder together with the cross-attention sublayer that reads from it.

The model factorizes the probability of a sequence as

$$
p(x_{1:T}) = \prod_{t=1}^{T} p(x_t \mid x_{<t})
$$

Each factor is a next-token prediction, which is the training task.

## Scaled Dot-Product Self-Attention

Given hidden states $X \in \mathbb{R}^{T \times d_{model}}$ and projections $W_Q, W_K, W_V \in \mathbb{R}^{d_{model} \times d_k}$:

$$
Q = XW_Q,\quad K = XW_K,\quad V = XW_V
$$

and

$$
\operatorname{Attn}(Q, K, V)
=
\operatorname{softmax}\left(\frac{QK^\top}{\sqrt{d_k}} + M\right)V
$$

where $M$ is the causal mask: $M_{ts} = 0$ for $s \le t$ and $-\infty$ for $s > t$. Future positions get weight zero after the softmax, so position $t$ attends only to $1,\dots,t$.

> [!warning] Causal masking is what makes teacher forcing valid
> Without the mask, position $t$ could attend to position $t+1$ and copy the token it is trained to predict. The mask allows every position to be trained in parallel while the model still matches the autoregressive factorization $p(x_t \mid x_{<t})$ used at generation time.

The $1/\sqrt{d_k}$ scale is from Vaswani et al. If the components of $q$ and $k$ are independent with mean 0 and variance 1, then $q \cdot k$ has variance $d_k$. At $d_k = 64$ unscaled scores have standard deviation 8, which pushes the softmax toward a one-hot output whose gradients are near zero.

## Multi-Head Attention

Multi-head attention computes $h$ attention maps in parallel, one per head:

$$
\operatorname{MHA}(X)
=
\operatorname{Concat}(\text{head}_1, \dots, \text{head}_h)W_O
$$

with

$$
\text{head}_i
=
\operatorname{Attn}(XW_Q^{(i)}, XW_K^{(i)}, XW_V^{(i)})
$$

Each head has $d_k = d_{model}/h$. The original transformer base model has $N = 6$ layers, $d_{model} = 512$, $d_{ff} = 2048$ and $h = 8$ heads, so $d_k = 64$.

## Decoder Block

GPT-style blocks since GPT-2 apply layer normalization at the input of each sub-block (pre-norm):

$$
\begin{aligned}
H_1 &= X + \operatorname{MHA}(\operatorname{LN}(X)) \\
H_2 &= H_1 + \operatorname{MLP}(\operatorname{LN}(H_1))
\end{aligned}
$$

The MLP has the form

$$
\operatorname{MLP}(x) = W_2 \phi(W_1x + b_1) + b_2
$$

with a hidden width of $4 d_{model}$ in the original transformer base model, GPT and GPT-2. The activation $\phi$ is ReLU in the original transformer and GELU in GPT and GPT-2.

The original transformer used post-norm, $\operatorname{LN}(X + \operatorname{Sublayer}(X))$. The GPT-2 paper compares its pre-norm block to a pre-activation residual network.

The full model is this block repeated $N$ times between an embedding and an unembedding:

```mermaid
flowchart TB
    tok["Token IDs"] --> emb["Token embedding + positional information"]
    emb --> ln1
    subgraph block["Decoder block, repeated N times"]
        ln1["LayerNorm"] --> attn["Causal self-attention"]
        attn --> add1["Add"]
        add1 --> ln2["LayerNorm"]
        ln2 --> mlp["MLP, ~4x expansion"]
        mlp --> add2["Add"]
    end
    emb -. "residual" .-> add1
    add1 -. "residual" .-> add2
    add2 --> lnf["Final LayerNorm"]
    lnf --> head["Unembedding to vocabulary logits"]
```

The dotted residual edges are the identity paths. The gradient reaching any block includes an unattenuated term through them, which helps stacks as deep as the 48 blocks of the largest GPT-2 model train stably.

## Positional Information

Without a mask, self-attention is permutation-equivariant, so input order has no effect. The causal mask breaks this symmetry (position $t$ sees exactly $t$ tokens), and Haviv et al. (2022) find that decoder-only language models without positional encodings learn position implicitly and remain competitive. Most models still supply position explicitly.

The original transformer adds sinusoidal encodings to the token embeddings:

$$
\operatorname{PE}(pos, 2i) = \sin\left(pos / 10000^{2i/d_{model}}\right)
$$

$$
\operatorname{PE}(pos, 2i+1) = \cos\left(pos / 10000^{2i/d_{model}}\right)
$$

GPT and GPT-2 add a learned embedding per position instead, which fixes the maximum context length. Rotary embeddings (RoPE), used by Llama-style models, rotate the queries and keys in every layer so that each score depends on the offset between positions ([[ml/serving-systems/transformers#Rotary positional encoding|details]]).

## Training and Generation

For a tokenized sequence, training maximizes

$$
\sum_{t=1}^{T} \log p(x_t \mid x_{<t})
$$

which is the same as minimizing next-token cross-entropy. Teacher forcing feeds the true prefix at every position, so one forward pass over $T$ tokens yields all $T$ predictions.

Generation samples a token from the last position's distribution, appends it, and repeats. Appending a token leaves earlier keys and values unchanged because of the mask, so implementations cache them and compute only the new position ([[ml/serving-systems/transformers#KV cache|KV cache]]).

## GPT-2 Architectural Details

Radford et al. train four decoder-only transformers with the following sizes:

| Parameters | Layers | $d_{model}$ |
| --- | ---: | ---: |
| 117M | 12 | 768 |
| 345M | 24 | 1024 |
| 762M | 36 | 1280 |
| 1542M | 48 | 1600 |

The GPT-2 repository later states that these counts are wrong. For the smallest model ($d = 768$), the token embedding has $50{,}257 \times 768 \approx 38.6\text{M}$ parameters and the position embedding $0.8\text{M}$. Each block has $4d^2$ attention weights and $8d^2$ MLP weights, $7.1\text{M}$ with biases, so 12 blocks hold $85.0\text{M}$. The unembedding reuses the token embedding, giving $124.4\text{M}$ in total, and the same count gives $354.8\text{M}$, $774.0\text{M}$ and $1557.6\text{M}$ for the larger models.

The paper lists several design changes relative to GPT:

- layer normalization moved to the input of each sub-block
- an extra layer norm after the final self-attention block
- vocabulary expanded to **50,257**
- context length increased from **512** to **1024**
- residual-layer weights scaled at initialization by $1/\sqrt{N_r}$, where $N_r$ is the number of residual layers

## Adoption of Decoder-Only Models for Language Modeling

Vaswani et al. gave the architectural argument for transformers: self-attention connects any two positions with a constant sequential path length and parallelizes training. GPT-2 adds the empirical finding that scaling this setup on WebText produces strong zero-shot transfer.

The GPT-2 paper reports that the **1.5B** parameter model achieves state-of-the-art results on **7 of 8** evaluated language-modeling datasets in a zero-shot setting while still underfitting WebText.

## NumPy Self-Attention

```python
import numpy as np

def causal_mask(T):
    mask = np.full((T, T), -1e9, dtype=np.float32)
    return np.triu(mask, k=1)

def softmax(x, axis=-1):
    x = x - x.max(axis=axis, keepdims=True)
    e = np.exp(x)
    return e / e.sum(axis=axis, keepdims=True)

def self_attention(x, Wq, Wk, Wv):
    # x: (batch, T, d_model)
    Q = x @ Wq
    K = x @ Wk
    V = x @ Wv
    scores = Q @ np.swapaxes(K, -1, -2) / np.sqrt(Q.shape[-1])
    scores = scores + causal_mask(x.shape[1])[None, :, :]
    probs = softmax(scores, axis=-1)
    return probs @ V
```

## PyTorch Block with `einops`

```python
import torch
import torch.nn as nn
from einops import rearrange

class CausalSelfAttention(nn.Module):
    def __init__(self, d_model: int, n_heads: int):
        super().__init__()
        assert d_model % n_heads == 0
        self.n_heads = n_heads
        self.head_dim = d_model // n_heads
        self.qkv = nn.Linear(d_model, 3 * d_model, bias=False)
        self.out = nn.Linear(d_model, d_model, bias=False)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        B, T, D = x.shape
        qkv = self.qkv(x)
        q, k, v = qkv.chunk(3, dim=-1)

        q = rearrange(q, "b t (h d) -> b h t d", h=self.n_heads)
        k = rearrange(k, "b t (h d) -> b h t d", h=self.n_heads)
        v = rearrange(v, "b t (h d) -> b h t d", h=self.n_heads)

        scores = torch.matmul(q, k.transpose(-1, -2)) / (self.head_dim ** 0.5)
        mask = torch.triu(torch.ones(T, T, device=x.device, dtype=torch.bool), diagonal=1)
        scores = scores.masked_fill(mask, float("-inf"))
        attn = scores.softmax(dim=-1)
        y = torch.matmul(attn, v)
        y = rearrange(y, "b h t d -> b t (h d)")
        return self.out(y)

class DecoderBlock(nn.Module):
    def __init__(self, d_model: int, n_heads: int, mlp_mult: int = 4):
        super().__init__()
        self.ln1 = nn.LayerNorm(d_model)
        self.attn = CausalSelfAttention(d_model, n_heads)
        self.ln2 = nn.LayerNorm(d_model)
        self.mlp = nn.Sequential(
            nn.Linear(d_model, mlp_mult * d_model),
            nn.GELU(),
            nn.Linear(mlp_mult * d_model, d_model),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        x = x + self.attn(self.ln1(x))
        x = x + self.mlp(self.ln2(x))
        return x
```

## Executable Experiment

The companion notebook trains a small character-level decoder on WikiText-2, plots optimization progress, samples text, and visualizes learned attention maps. The model is small enough to train on a laptop.

[Run the decoder-only Transformer experiment](/ml/deep-learning/decoder-only-transformer-on-wikitext-2.ipynb)

## Complexity

For sequence length $T$ and width $d$, one layer spends $O(T^2 d)$ on attention scores and value sums and $O(Td^2)$ on projections and the MLP. Per token that is about $4Td$ against $24d^2$ FLOPs, a ratio of $T/6d$, which is 0.22 for GPT-2 small at $T = 1024$. A direct implementation also stores a $T \times T$ score matrix per head.

## Related Notes

- [[ml/deep-learning/encoder-decoder-transformers|Encoder-Decoder Transformers]]
- [[ml/serving-systems/transformers|Transformer Architecture and Implementation]]
- [[ml/deep-learning/modeling-architecture-and-data|Modeling, Architecture, and Data]]

## Sources

- [Vaswani et al. (2017), Attention Is All You Need](https://arxiv.org/abs/1706.03762)
- [Radford et al. (2019), Language Models are Unsupervised Multitask Learners](https://cdn.openai.com/better-language-models/language_models_are_unsupervised_multitask_learners.pdf)
- [Radford et al. (2018), Improving Language Understanding by Generative Pre-Training](https://cdn.openai.com/research-covers/language-unsupervised/language_understanding_paper.pdf)
- [openai/gpt-2 repository](https://github.com/openai/gpt-2)
- [Haviv et al. (2022), Transformer Language Models without Positional Encodings Still Learn Positional Information](https://arxiv.org/abs/2203.16634)
- [einops documentation](https://einops.rocks/)
