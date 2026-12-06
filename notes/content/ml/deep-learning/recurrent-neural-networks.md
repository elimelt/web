---
title: Recurrent Neural Networks
aliases:
  - /ml/deep-learning/character-level-rnn-on-wikitext-2
  - /deep-learning/character-level-rnn-on-wikitext-2
category: Deep Learning
tags:
  - deep learning
  - rnn
  - lstm
  - gru
  - sequence modeling
  - attention
date: 2026-07-31
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Recurrent neural networks from the simple recurrent network upward, including backpropagation through time, the vanishing-gradient problem, LSTM, GRU, and the fixed-length bottleneck that attention was introduced to remove.
sources:
  - title: Elman (1990), Finding Structure in Time
    url: https://papers.baulab.info/papers/Elman-1990.pdf
    type: paper
  - title: Hochreiter and Schmidhuber (1997), Long Short-Term Memory
    url: https://deeplearning.cs.cmu.edu/S23/document/readings/LSTM.pdf
    type: paper
  - title: Gers, Schmidhuber, and Cummins (2000), Learning to Forget, Continual Prediction with LSTM
    url: https://doi.org/10.1162/089976600300015015
    type: paper
  - title: Pascanu, Mikolov, and Bengio (2013), On the Difficulty of Training Recurrent Neural Networks
    url: https://arxiv.org/abs/1211.5063
    type: paper
  - title: Bahdanau, Cho, and Bengio (2014), Neural Machine Translation by Jointly Learning to Align and Translate
    url: https://arxiv.org/abs/1409.0473
    type: paper
---

A recurrent neural network (RNN) is a sequence model that applies the same parameterized transition at every time step, computing a hidden state from the previous hidden state and the current input.

RNNs were the principal neural sequence model before transformers. They also make explicit the central optimization problem of sequence learning, in which both information and gradients must pass through repeated applications of the same transition.

## The Elman Simple Recurrent Network

[Elman's simple recurrent network](https://papers.baulab.info/papers/Elman-1990.pdf) predicts the next symbol from the current input and a copy of the previous hidden state, held in a layer of context units. At time step $t$:

$$
h_t = \phi(W_{xh}x_t + W_{hh}h_{t-1} + b_h)
$$

with output logits

$$
o_t = W_{hy}h_t + b_y
$$

where $x_t$ is the input (a one-hot symbol or an embedding), $\phi$ is an elementwise nonlinearity such as $\tanh$, and a softmax over $o_t$ gives the distribution of the next symbol.

The model's inductive bias consists of three assumptions:

- the same parameters are reused at every time step
- the hidden state is the memory
- prediction is a function of the current input plus that memory

Elman's paper framed temporal structure as something a model could infer from regularities in the raw sequence rather than from manually defined symbolic units.

## Backpropagation Through Time

Unrolled over $T$ steps, the RNN is a depth-$T$ network with shared parameters:

```mermaid
flowchart LR
    h0["h0"] --> c1["cell"]
    x1["x1"] --> c1
    c1 --> o1["o1"]
    c1 -- "h1" --> c2["cell"]
    x2["x2"] --> c2
    c2 --> o2["o2"]
    c2 -- "h2" --> c3["cell"]
    x3["x3"] --> c3
    c3 --> o3["o3"]
    c3 -- "h3" --> etc["..."]
```

Every "cell" box is the same function with the same $W_{xh}$, $W_{hh}$, $b_h$. Backpropagation through time (BPTT) is ordinary backpropagation on this unrolled graph, summing the gradients of the shared weights over steps.

For total loss $\mathcal{L} = \sum_{t} \mathcal{L}_t$, the gradient to an early hidden state contains repeated Jacobian products:

$$
\frac{\partial \mathcal{L}}{\partial h_t}
=
\sum_{k=t}^{T}
\frac{\partial \mathcal{L}_k}{\partial h_k}
\prod_{j=t+1}^{k}
\frac{\partial h_j}{\partial h_{j-1}}
$$

Each factor is the Jacobian of one step,

$$
\frac{\partial h_j}{\partial h_{j-1}} = \operatorname{diag}\big(\phi'(a_j)\big)\, W_{hh}
$$

where $a_j$ is the argument of $\phi$ at step $j$. For $\tanh$, $\phi' \le 1$, so each factor has norm at most the largest singular value of $W_{hh}$. If that value is below 1, the term from a loss $k - t$ steps later shrinks geometrically in $k - t$ and the gradient vanishes; if $W_{hh}$ amplifies some direction and the units are not saturated, the product can explode ([Pascanu, Mikolov, and Bengio, 2013](https://arxiv.org/abs/1211.5063)). For a scalar linear recurrence $h_j = w h_{j-1} + x_j$ the product over 50 steps is $w^{50}$: about 0.005 for $w = 0.9$ and 117 for $w = 1.1$.

Gradient clipping, which rescales the gradient when its norm exceeds a threshold, handles explosion. Vanishing gradients were addressed mainly by changing the architecture, as in the LSTM. Training usually truncates BPTT to fixed-length windows.

## LSTM

The central idea of [Hochreiter and Schmidhuber (1997)](https://deeplearning.cs.cmu.edu/S23/document/readings/LSTM.pdf) is a path for **constant error flow** through a memory cell. In the original LSTM the cell update is $c_t = c_{t-1} + i_t \odot \tilde{c}_t$: the self-connection has fixed weight 1.0, so error flows back along it unscaled. The paper calls this a **constant error carousel** and reports bridging lags in excess of **1000** steps. Input and output gates control cell writes and reads. [Gers, Schmidhuber, and Cummins (2000)](https://doi.org/10.1162/089976600300015015) added the forget gate $f_t$, because a cell with self-weight 1 can grow without bound on a continual input stream. A common modern formulation is

$$
\begin{aligned}
f_t &= \sigma(W_f [h_{t-1}; x_t] + b_f) \\
i_t &= \sigma(W_i [h_{t-1}; x_t] + b_i) \\
\tilde{c}_t &= \tanh(W_c [h_{t-1}; x_t] + b_c) \\
c_t &= f_t \odot c_{t-1} + i_t \odot \tilde{c}_t \\
o_t &= \sigma(W_o [h_{t-1}; x_t] + b_o) \\
h_t &= o_t \odot \tanh(c_t)
\end{aligned}
$$

Along the cell path, ignoring the dependence of the gates on $h_{t-1}$, $\partial c_t / \partial c_{t-1} = \operatorname{diag}(f_t)$: a gate value the network can hold near 1, in place of the product of $W_{hh}$ and $\tanh$ derivatives in a vanilla RNN.

## GRU

The gated recurrent unit of [Cho et al. (2014)](https://arxiv.org/abs/1406.1078) keeps a single state vector and uses two gates:

$$
\begin{aligned}
z_t &= \sigma(W_z x_t + U_z h_{t-1}) \\
r_t &= \sigma(W_r x_t + U_r h_{t-1}) \\
\tilde{h}_t &= \tanh(W_h x_t + U_h(r_t \odot h_{t-1})) \\
h_t &= (1 - z_t)\odot h_{t-1} + z_t \odot \tilde{h}_t
\end{aligned}
$$

The update gate $z_t$ interpolates between the old state and the candidate, so the update is additive and gate-controlled as in the LSTM. Cho et al. and PyTorch's `nn.GRU` swap $z_t$ and $1 - z_t$, a relabeling of the gate.

## Encoder-Decoder Models and Attention

An RNN encoder-decoder for translation ([Cho et al., 2014](https://arxiv.org/abs/1406.1078)) compresses the source sentence into one fixed-length vector, from which a second RNN generates the target. [Bahdanau, Cho, and Bengio (2014)](https://arxiv.org/abs/1409.0473) conjecture that this vector is a bottleneck, and in their experiments the basic encoder-decoder loses BLEU sharply on longer sentences. Their extension lets the decoder **search softly** over source positions. A bidirectional encoder produces an annotation $h_j$ for each source position $j$, and decoder step $i$ reads a weighted average of them:

$$
\begin{aligned}
c_i &= \sum_{j=1}^{T_x} \alpha_{ij} h_j \\
\alpha_{ij} &= \frac{\exp(e_{ij})}{\sum_{k=1}^{T_x} \exp(e_{ik})} \\
e_{ij} &= v_a^\top \tanh(W_a s_{i-1} + U_a h_j)
\end{aligned}
$$

where $s_{i-1}$ is the decoder state. The alignment weights determine, for each output step, which source positions are read, so no fixed-width vector has to hold the entire source. [[ml/deep-learning/encoder-decoder-transformers|Transformers]] keep the attention and remove the recurrence.

## NumPy Vanilla RNN

```python
import numpy as np

class VanillaRNN:
    def __init__(self, d_in, d_hidden, d_out, seed=0):
        rng = np.random.default_rng(seed)
        self.Wxh = rng.normal(0, 0.1, size=(d_hidden, d_in))
        self.Whh = rng.normal(0, 0.1, size=(d_hidden, d_hidden))
        self.bh = np.zeros(d_hidden)
        self.Why = rng.normal(0, 0.1, size=(d_out, d_hidden))
        self.by = np.zeros(d_out)

    def step(self, x_t, h_prev):
        h_t = np.tanh(x_t @ self.Wxh.T + h_prev @ self.Whh.T + self.bh)
        o_t = h_t @ self.Why.T + self.by
        return h_t, o_t

    def forward(self, x):
        B, T, _ = x.shape
        h = np.zeros((B, self.Whh.shape[0]))
        outputs = []
        for t in range(T):
            h, o = self.step(x[:, t], h)
            outputs.append(o)
        return np.stack(outputs, axis=1)
```

## PyTorch LSTM Language Model

```python
import torch
import torch.nn as nn

class LSTMLM(nn.Module):
    def __init__(self, vocab_size: int, d_model: int, n_layers: int = 2):
        super().__init__()
        self.embed = nn.Embedding(vocab_size, d_model)
        self.rnn = nn.LSTM(
            input_size=d_model,
            hidden_size=d_model,
            num_layers=n_layers,
            batch_first=True,
        )
        self.lm_head = nn.Linear(d_model, vocab_size, bias=False)

    def forward(self, token_ids: torch.Tensor) -> torch.Tensor:
        x = self.embed(token_ids)
        h, _ = self.rnn(x)
        return self.lm_head(h)
```

## Executable Experiment

The companion notebook trains a small character-level GRU on WikiText-2 with truncated BPTT over 128-character windows and gradient clipping, reaching about 1.75 nats per character after 400 steps.

[Run the character-level RNN experiment](/ml/deep-learning/character-level-rnn-on-wikitext-2.ipynb)

## Where RNNs Remain in Use

- streaming settings where strict online updates are natural
- smaller-scale sequence problems
- domains where state compression is acceptable and low latency matters, since per-step cost is constant in sequence length

Their main limitations are that the hidden state is a narrow information bottleneck and that $h_t$ depends on $h_{t-1}$, so training cannot be parallelized across time steps. Attention relaxes the bottleneck by making memory access a data-dependent retrieval.

## Related Notes

- [[ml/nlp/reading/neural-networks|Feedforward Neural Networks]]
- [[ml/serving-systems/sparsity-notes|Faster Causal Self Attention]]
- [[ml/deep-learning/neural-networks-from-scratch|Neural Networks from Scratch]]
- [[ml/deep-learning/encoder-decoder-transformers|Encoder-Decoder Transformers]]
- [[ml/deep-learning/decoder-only-transformers|Decoder-Only Transformers]]

## Sources

- [Elman (1990), Finding Structure in Time](https://papers.baulab.info/papers/Elman-1990.pdf)
- [Hochreiter and Schmidhuber (1997), Long Short-Term Memory](https://deeplearning.cs.cmu.edu/S23/document/readings/LSTM.pdf)
- [Gers, Schmidhuber, and Cummins (2000), Learning to Forget: Continual Prediction with LSTM](https://doi.org/10.1162/089976600300015015)
- [Pascanu, Mikolov, and Bengio (2013), On the Difficulty of Training Recurrent Neural Networks](https://arxiv.org/abs/1211.5063)
- [Bahdanau, Cho, and Bengio (2014), Neural Machine Translation by Jointly Learning to Align and Translate](https://arxiv.org/abs/1409.0473)
