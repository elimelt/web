---
title: Encoder-Decoder Transformers
category: Deep Learning
tags:
  - deep learning
  - transformers
  - attention
  - self-attention
  - cross attention
  - seq2seq
  - translation
date: 2026-07-31
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: The original transformer architecture, including encoder and decoder stacks, cross-attention, positional encoding, optimization details, and sequence-to-sequence training.
sources:
  - title: Vaswani et al. (2017), Attention Is All You Need
    url: https://arxiv.org/abs/1706.03762
    type: paper
  - title: Bahdanau, Cho, and Bengio (2014), Neural Machine Translation by Jointly Learning to Align and Translate
    url: https://arxiv.org/abs/1409.0473
    type: paper
  - title: Xiong et al. (2020), On Layer Normalization in the Transformer Architecture
    url: https://arxiv.org/abs/2002.04745
    type: paper
  - title: einops
    url: https://einops.rocks/
    type: docs
---

An encoder-decoder transformer is a sequence-to-sequence model in which an encoder maps the source sequence to a sequence of hidden states and a decoder generates the target sequence autoregressively. Each decoder layer attends to the target prefix through masked self-attention and to the encoder's states through cross-attention.

This is the architecture of the original transformer of Vaswani et al. (2017). Cross-attention from the decoder into the separately encoded source is the component that distinguishes it from a [[ml/deep-learning/decoder-only-transformers|decoder-only]] stack of self-attention layers.

## What Problem It Solves

Given source tokens $x_{1:S}$ and target tokens $y_{1:T}$, model

$$
p(y_{1:T} \mid x_{1:S}) = \prod_{t=1}^{T} p(y_t \mid y_{<t}, x_{1:S})
$$

Under this factorization,

- the full source sequence is available
- the target is generated autoregressively
- each target step can condition on the whole source

Translation and many other transduction tasks have this structure.

## Bahdanau Attention

Bahdanau, Cho, and Bengio argued that compressing the source into one fixed-length vector was the bottleneck of recurrent encoder-decoders. They proposed that the decoder form a context vector for each output step $i$ by attending softly over the encoder's per-token states (annotations) $h_j$:

$$
c_i = \sum_{j=1}^{T_x} \alpha_{ij} h_j
$$

with

$$
\alpha_{ij} = \frac{\exp(e_{ij})}{\sum_{k=1}^{T_x}\exp(e_{ik})},
\qquad
e_{ij} = a(s_{i-1}, h_j)
$$

where $s_{i-1}$ is the previous decoder state and $a$ is a small feed-forward network (additive attention). The transformer keeps this soft alignment as cross-attention, scores it with a scaled dot product, and replaces recurrence with attention layers.

## The Original Transformer Architecture

The base model of Vaswani et al. uses:

- **$N = 6$** encoder layers
- **$N = 6$** decoder layers
- **$d_{model} = 512$**
- **$d_{ff} = 2048$**
- **$h = 8$** attention heads, each with $d_k = d_v = d_{model}/h = 64$
- dropout rate **0.1**

The "big" model uses $d_{model} = 1024$, $d_{ff} = 4096$ and $h = 16$.

## Encoder

Each encoder layer applies unmasked self-attention followed by a positionwise feed-forward network. Each sublayer is wrapped in a residual connection followed by layer normalization (the post-norm placement):

$$
\operatorname{EncoderLayer}(x)
=
\operatorname{LayerNorm}\left(x + \operatorname{Sublayer}(x)\right)
$$

The feed-forward block is

$$
\operatorname{FFN}(x) = \max(0, xW_1 + b_1)W_2 + b_2
$$

## Decoder

Each decoder layer contains three sublayers:

1. masked self-attention over the target prefix
2. encoder-decoder attention (cross-attention)
3. feed-forward network

As in the encoder, each sublayer has a residual connection and layer normalization.

```mermaid
flowchart LR
    subgraph enc["Encoder, x N"]
        src["Source tokens + positions"] --> esa["Self-attention, unmasked"]
        esa --> effn["Feed-forward"]
    end
    subgraph dec["Decoder, x N"]
        tgt["Target prefix + positions"] --> dsa["Masked self-attention"]
        dsa --> xattn["Cross-attention"]
        xattn --> dffn["Feed-forward"]
    end
    effn -- "K, V" --> xattn
    dffn --> out["Softmax over target vocabulary"]
```

The edge from encoder to decoder is the only connection between the two stacks. Every decoder layer attends to the same tensor, the output of the last encoder layer, through its own key and value projections.

## Cross-Attention

Cross-attention differs from self-attention only in where its inputs come from: queries from decoder states, keys and values from encoder states.

$$
\operatorname{CrossAttn}(Q_{dec}, K_{enc}, V_{enc})
=
\operatorname{softmax}\left(\frac{Q_{dec}K_{enc}^\top}{\sqrt{d_k}}\right)V_{enc}
$$

Target position $t$ thus attends to the source positions relevant to predicting $y_t$.

For example, with $S = 6$ source tokens, $T = 4$ target positions and the base model, one head has a $4 \times 64$ query matrix and $6 \times 64$ key and value matrices. The $4 \times 6$ score matrix holds, in row $t$, a distribution over the six source positions, the counterpart of $\alpha_{ij}$ above.

> [!tip] Cross-attention is self-attention with one substitution
> The heads, scaling, softmax and output projection are unchanged; only the inputs differ. No causal mask is needed, because the entire source is observed. In a padded batch, a padding mask hides the source pad positions.

## Positional Encoding

Because the transformer has neither recurrence nor convolution, position information must be supplied explicitly. The paper uses sinusoidal positional encodings:

$$
\operatorname{PE}(pos, 2i)
=
\sin\left(pos / 10000^{2i/d_{model}}\right)
$$

$$
\operatorname{PE}(pos, 2i+1)
=
\cos\left(pos / 10000^{2i/d_{model}}\right)
$$

These are added to the token embeddings, which the paper scales by $\sqrt{d_{model}}$.

## Training and Inference

Training uses teacher forcing: the decoder input is the reference target shifted right by one position behind a start token, so position $t$ sees $y_{<t}$ and predicts $y_t$. The causal mask lets all $T$ positions train in parallel.

At inference the encoder runs once, and the decoder generates one token at a time, feeding each output back in. The cross-attention keys and values depend only on the encoder output, so each layer computes them once; the self-attention keys and values of the prefix go in a [[ml/serving-systems/memory-management|KV cache]]. The paper decodes with [[ml/nlp/decoding-strategies|beam search]] (beam size 4, length penalty $\alpha = 0.6$).

## Optimization Details

The paper trains with Adam ($\beta_1 = 0.9$, $\beta_2 = 0.98$, $\epsilon = 10^{-9}$) and learning rate

$$
\operatorname{lrate}
=
d_{model}^{-0.5}
\min\left(\text{step}^{-0.5}, \text{step} \cdot \text{warmup}^{-1.5}\right)
$$

with **4000 warmup steps**. The rate rises linearly to a peak at step 4000 of $512^{-0.5} \cdot 4000^{-0.5} \approx 7.0 \times 10^{-4}$, then decays as $\text{step}^{-0.5}$.

They also use **label smoothing** with $\epsilon_{ls} = 0.1$, which the paper says hurts perplexity but improves accuracy and BLEU.

## Experimental Result

The paper reports:

- **28.4 BLEU** on WMT 2014 English-to-German, more than 2 BLEU above the best previously reported models, including ensembles
- **41.8 BLEU** on WMT 2014 English-to-French, a single-model state of the art
- training of the big English-to-French model in **3.5 days on 8 P100 GPUs**

Both came at a fraction of the training FLOPs of the recurrent and convolutional models compared.

## NumPy Cross-Attention

```python
import numpy as np

def softmax(x, axis=-1):
    x = x - x.max(axis=axis, keepdims=True)
    e = np.exp(x)
    return e / e.sum(axis=axis, keepdims=True)

def cross_attention(dec_states, enc_states, Wq, Wk, Wv):
    Q = dec_states @ Wq
    K = enc_states @ Wk
    V = enc_states @ Wv
    scores = Q @ np.swapaxes(K, -1, -2) / np.sqrt(Q.shape[-1])
    probs = softmax(scores, axis=-1)
    return probs @ V
```

## PyTorch Decoder Block with Cross-Attention

The block below uses pre-norm, $x + \operatorname{Sublayer}(\operatorname{LayerNorm}(x))$, unlike the post-norm [[#Encoder|encoder]] formula; pre-norm can train without warmup ([Xiong et al., 2020](https://arxiv.org/abs/2002.04745)).

```python
import torch
import torch.nn as nn
from einops import rearrange

class MultiHeadAttention(nn.Module):
    def __init__(self, d_model: int, n_heads: int):
        super().__init__()
        assert d_model % n_heads == 0
        self.n_heads = n_heads
        self.head_dim = d_model // n_heads
        self.q_proj = nn.Linear(d_model, d_model, bias=False)
        self.k_proj = nn.Linear(d_model, d_model, bias=False)
        self.v_proj = nn.Linear(d_model, d_model, bias=False)
        self.out = nn.Linear(d_model, d_model, bias=False)

    def forward(self, q_in, k_in, v_in, causal=False):
        Tq, Tk = q_in.shape[1], k_in.shape[1]
        q = rearrange(self.q_proj(q_in), "b t (h d) -> b h t d", h=self.n_heads)
        k = rearrange(self.k_proj(k_in), "b t (h d) -> b h t d", h=self.n_heads)
        v = rearrange(self.v_proj(v_in), "b t (h d) -> b h t d", h=self.n_heads)

        scores = torch.matmul(q, k.transpose(-1, -2)) / (self.head_dim ** 0.5)
        if causal:
            mask = torch.triu(torch.ones(Tq, Tk, device=q_in.device, dtype=torch.bool), diagonal=1)
            scores = scores.masked_fill(mask, float("-inf"))
        attn = scores.softmax(dim=-1)
        out = torch.matmul(attn, v)
        out = rearrange(out, "b h t d -> b t (h d)")
        return self.out(out)

class Seq2SeqDecoderBlock(nn.Module):
    def __init__(self, d_model: int, n_heads: int):
        super().__init__()
        self.ln1 = nn.LayerNorm(d_model)
        self.self_attn = MultiHeadAttention(d_model, n_heads)
        self.ln2 = nn.LayerNorm(d_model)
        self.cross_attn = MultiHeadAttention(d_model, n_heads)
        self.ln3 = nn.LayerNorm(d_model)
        self.mlp = nn.Sequential(
            nn.Linear(d_model, 4 * d_model),  # d_ff = 2048 when d_model = 512
            nn.ReLU(),
            nn.Linear(4 * d_model, d_model),
        )

    def forward(self, y, enc):
        h = self.ln1(y)
        y = y + self.self_attn(h, h, h, causal=True)
        y = y + self.cross_attn(self.ln2(y), enc, enc, causal=False)
        y = y + self.mlp(self.ln3(y))
        return y
```

## Where Encoder-Decoder Models Remain in Use

- translation
- summarization from a fully observed source
- speech or vision to text, as in [[ml/serving-systems/padded-encoder-decoder|Whisper]]
- tasks where source and target have distinct roles

A decoder-only model handles these by concatenating source and target into one causally masked sequence.

## Related Notes

- [[ml/deep-learning/decoder-only-transformers|Decoder-Only Transformers]]
- [[ml/deep-learning/recurrent-neural-networks|Recurrent Neural Networks]]

## Sources

- [Vaswani et al. (2017), Attention Is All You Need](https://arxiv.org/abs/1706.03762)
- [Bahdanau, Cho, and Bengio (2014), Neural Machine Translation by Jointly Learning to Align and Translate](https://arxiv.org/abs/1409.0473)
- [Xiong et al. (2020), On Layer Normalization in the Transformer Architecture](https://arxiv.org/abs/2002.04745)
- [einops documentation](https://einops.rocks/)
