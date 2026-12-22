---
title: Modeling, Architecture, and Data
category: Deep Learning
tags:
  - deep learning
  - modeling
  - architecture
  - data representation
  - regularization
  - attention
  - resnet
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Choosing the objective, data representation, model class and training setup of a model, with emphasis on inductive bias and optimization stability. Scaling laws and compute-optimal training are worked through, along with the way inference cost changes the preferred model size.
sources:
  - title: Deep Residual Learning for Image Recognition
    url: https://arxiv.org/abs/1512.03385
    type: paper
  - title: Attention Is All You Need
    url: https://arxiv.org/abs/1706.03762
    type: paper
  - title: Ioffe and Szegedy (2015), Batch Normalization
    url: https://arxiv.org/abs/1502.03167
    type: paper
  - title: Kaplan et al. (2020), Scaling Laws for Neural Language Models
    url: https://arxiv.org/abs/2001.08361
    type: paper
  - title: Hoffmann et al. (2022), Training Compute-Optimal Large Language Models
    url: https://arxiv.org/abs/2203.15556
    type: paper
  - title: Touvron et al. (2023), LLaMA - Open and Efficient Foundation Language Models
    url: https://arxiv.org/abs/2302.13971
    type: paper
  - title: Srivastava et al. (2014), Dropout
    url: https://www.cs.toronto.edu/~rsalakhu/papers/srivastava14a.pdf
    type: paper
  - title: Besiroglu et al. (2024), Chinchilla Scaling - A replication attempt
    url: https://arxiv.org/abs/2404.10102
    type: paper
  - title: Porian et al. (2024), Resolving Discrepancies in Compute-Optimal Scaling of Language Models
    url: https://arxiv.org/abs/2406.19146
    type: paper
---

LLaMA-7B was trained on 1T tokens, about 143 per parameter, far beyond the guideline of about 20 tokens per parameter for compute-optimal training. The extra tokens give a smaller model for a given loss, and a smaller model costs less to serve on every token. The deciding constraint was inference cost, which is a property of deployment.

Which resource is the binding constraint (training compute, inference cost or labeled data) is settled before architecture and size are chosen, together with what the model must predict and what structure the data has. Designing a model for a supervised learning problem means choosing the prediction target and loss, the representation of the data, the model class and its inductive biases, and the allocation of training compute between parameters and data.

## Start from the Interface

A supervised learning problem is defined independently of any model class, by

- input space $x$
- output space $y$
- loss $\mathcal{L}(\hat{y}, y)$
- deployment constraints

Examples of such interfaces include

- token sequence to next token
- image to class label
- image to dense segmentation mask
- graph to node labels
- feature vector to scalar score

The output head and the loss follow from the interface. Classification uses cross-entropy, regression a real-valued loss, and autoregressive generation a factorized log-likelihood.

## Architecture as Inductive Bias

Each architecture encodes assumptions about the structure of its input.

| Data structure | Bias | Typical architecture |
| --- | --- | --- |
| tabular or fixed vectors | dense interactions | MLP |
| 2D grids | locality and translation equivariance | CNN |
| ordered sequences | state evolution through time | RNN / LSTM / GRU |
| long-range relational sequences | content-based routing | Transformer |
| irregular graphs | neighborhood message passing | GNN |

Each row of the table corresponds to an assumption about the data. A CNN assumes that a pattern is equally relevant at every position of the grid. An RNN assumes that the past can be summarized in a fixed-size state, and a GNN that a node's neighbors are informative about it. The choice of architecture determines which of these assumptions are built into the model and which must instead be learned from data.

An architecture thus encodes a hypothesis about which symmetries of the data are relevant. When the hypothesis holds, the model requires fewer parameters and less data. When it does not, the model either cannot represent the dependencies that matter or needs more data to learn around the constraint.

## Bias and Variance in the Architecture

A high-capacity model can represent a large class of functions, but with finite data and finite compute, training need not find one that generalizes.

When the structure of the data is known, it can be encoded in the architecture, for example with

- local convolutions instead of a fully connected image classifier
- causal masking instead of unconstrained sequence attention
- message passing instead of flattening a graph into arbitrary order

## Optimization Choices That Change the Architecture

Techniques often described as training tricks also change the effective architecture.

### Residual Connections

ResNet reframes a block as

$$
y = x + F(x)
$$

so that the block learns a residual instead of the mapping $H(x)$ directly. The paper's motivation is the **degradation problem**. Deeper plain nets can have higher training error than shallower ones, even though a deeper model contains the shallower solution as a special case via identity layers. The identity path gives activations and gradients a route that bypasses $F$.

### Normalization

BatchNorm inserts

$$
\hat{x}^{(k)} = \frac{x^{(k)} - \mu_\mathcal{B}^{(k)}}{\sqrt{(\sigma_\mathcal{B}^{(k)})^2 + \epsilon}},
\qquad
y^{(k)} = \gamma^{(k)} \hat{x}^{(k)} + \beta^{(k)}
$$

into the network. During training $\mu_\mathcal{B}$ and $\sigma_\mathcal{B}$ are computed over the mini-batch, so the output is invariant to the scale of the weights that produce $x$. In practice this permits larger learning rates and reduces sensitivity to initialization.

### Regularization

Dropout changes the training distribution itself. Instead of a single deterministic hidden layer, training samples a different subnetwork for each training example from a family that shares weights. Weight decay changes which solutions have low regularized loss. Data augmentation changes which invariances the training objective favors.

When the architecture is appropriate for the data, these choices can affect the result more than further architectural changes.

## Data Choices

A model receives information about the task only through the tensors constructed from the data. The relevant choices include

- tokenization
- feature extraction
- target construction
- balancing or reweighting
- negative sampling
- train/validation split
- augmentation
- deduplication

For sequence models these choices can change the task itself. Bahdanau attention was motivated by the failure of fixed-length sentence encodings. GPT-style language modeling depends strongly on tokenization and context length, and recommender training depends strongly on how negatives are sampled.

## Compute, Data, and Scale

For language models, the relationship between loss, model size, data and compute has been measured precisely enough to be used for planning. $N$ denotes the parameter count; Kaplan et al. exclude embedding parameters and Hoffmann et al. include them. $D$ is the number of training tokens, $C$ the training compute in FLOPs, and $L$ the autoregressive cross-entropy loss in nats per token. For dense transformers, training cost is approximately

$$
C \approx 6ND
$$

FLOPs, since a forward pass costs about $2N$ FLOPs per token and the backward pass about $4N$ ([Kaplan et al. 2020](https://arxiv.org/abs/2001.08361), §2.1). The relations below are empirical fits to training runs.

### Kaplan-style scaling

[Kaplan et al. (2020)](https://arxiv.org/abs/2001.08361) found that when only one resource limits performance, loss follows a power law in that resource:

$$
L(N) = \left(\frac{N_c}{N}\right)^{\alpha_N}, \quad
L(D) = \left(\frac{D_c}{D}\right)^{\alpha_D}, \quad
\alpha_N \approx 0.076, \;\; \alpha_D \approx 0.095,
$$

with $N_c \approx 8.8 \times 10^{13}$, $D_c \approx 5.4 \times 10^{13}$, and loss along the compute-efficient frontier falling as $L \propto C^{-0.050}$. Within a wide range of shapes, the ratio of width to depth has little effect on loss compared with total scale. Larger models are more sample-efficient. For a fixed budget, the paper concluded that $N \propto C^{0.73}$, so that most additional compute should go to model size: "optimally compute-efficient training involves training very large models on a relatively modest amount of data and stopping significantly before convergence."

### Chinchilla: compute-optimal rebalanced

[Hoffmann et al. (2022)](https://arxiv.org/abs/2203.15556) repeated the measurement with the learning-rate schedule matched to each token budget. They attributed the difference from Kaplan mainly to Kaplan's single fixed schedule, whose intermediate checkpoints overstate the loss reachable with fewer tokens. [Porian et al. (2024)](https://arxiv.org/abs/2406.19146) later found the decay schedule inessential and traced the discrepancy to last-layer compute, warmup duration and optimizer tuning at small scale. Hoffmann et al. estimated the optimum three ways, which gave $N^\star \propto C^{a}$ and $D^\star \propto C^{1-a}$ with $a$ between 0.46 and 0.50. Parameters and tokens should therefore scale **together**, at about 20 tokens per parameter, in place of Kaplan's $N \propto C^{0.73}$.

Their third method fits a parametric loss surface:

$$
L(N, D) = E + \frac{A}{N^{\alpha}} + \frac{B}{D^{\beta}}.
$$

$E$ is the irreducible entropy of text; the other two terms are the finite-model and finite-data penalties. The constants published with it (their eq. 10, with $\alpha \approx 0.34$ and $\beta \approx 0.28$) imply a tokens-per-parameter ratio that grows with budget, which contradicts the other two methods. [Besiroglu et al. (2024)](https://arxiv.org/abs/2404.10102) could not reproduce that fit from the same data. Their refit,

$$
E \approx 1.82,\; A \approx 482,\; B \approx 2085,\; \alpha \approx 0.35,\; \beta \approx 0.37,
$$

puts the optimum between 17 and 22 tokens per parameter from $10^{21}$ to $10^{25}$ FLOPs, and the calculations below use it. The principal validation was that Chinchilla (70B parameters, 1.4T tokens) outperformed Gopher (280B parameters, 300B tokens) on a large range of downstream tasks. Both used the same training budget, about $5.76 \times 10^{23}$ FLOPs. Under the refit surface, $L(N,D)$ is 1.974 for Chinchilla's allocation and 2.000 for Gopher's, consistent with that result. The 4x smaller model also has 4x lower inference cost per token.

### A worked sizing example

Consider a training budget of $C = 10^{23}$ FLOPs. We evaluate the refit surface at several values of $N$, with $D = C/6N$.

| Allocation | $N$ | $D$ | predicted $L$ |
| --- | --- | --- | --- |
| fit optimum | 29B | 570B | 2.032 |
| half-size model | 15B | 1.1T | 2.039 |
| 2x larger model | 59B | 280B | 2.039 |
| Gopher-style | 280B | 60B | 2.106 |

The optimum at this budget is near 29B parameters and 570B tokens, about 19 tokens per parameter. Near the optimum the predicted loss is flat. Halving or doubling $N$ at fixed compute raises it by 0.007 nats. The Gopher-style allocation, about 10x past the optimum in $N$, raises it by 0.074 nats.

### Inference changes the optimum

Compute-optimal allocation ignores serving, whose cost scales with $N$ for every token generated over the model's deployment. [LLaMA](https://arxiv.org/abs/2302.13971) made this argument explicitly: the Chinchilla objective "disregards the inference budget," and given a target quality level "the preferred model is not the fastest to train but the fastest at inference." Touvron et al. accordingly trained 7B to 65B models on 1 to 1.4T tokens, and [Llama 2](https://arxiv.org/abs/2307.09288) increased the count to 2T.

| Model | $N$ | $D$ | tokens/param |
| --- | --- | --- | --- |
| GPT-3 (2020) | 175B | 300B | ~1.7 |
| Gopher (2021) | 280B | 300B | ~1.1 |
| Chinchilla (2022) | 70B | 1.4T | 20 |
| LLaMA-7B (2023) | 7B | 1T | ~143 |
| Llama 2-70B (2023) | 70B | 2T | ~29 |

By the Chinchilla criterion, the models before Chinchilla were undertrained, and the open models after LLaMA are deliberately overtrained. They spend additional training compute once to reduce inference compute on every token served. The refit surface quantifies the cost. LLaMA-7B's allocation predicts $L \approx 2.084$; the same $4.2 \times 10^{22}$ FLOPs allocated compute-optimally (about 19B parameters and 370B tokens) predicts 2.068. LLaMA-7B gives up 0.016 nats of predicted loss for a model 2.7x smaller, with 2.7x less inference compute per token.

> [!tip] Flat loss optimum and inference cost
> Near the compute-optimal allocation, a factor of 2 in $N$ at fixed compute changes the predicted loss by under 0.01 nats, while halving $N$ halves the cost of every token the model serves. When deployment volume is large, this asymmetry makes the smaller, overtrained model the lower-cost choice, although it is "suboptimal" by the training-only criterion.

Architecture affects the same tradeoff. Sparse mixture-of-experts models decouple parameter count from per-token FLOPs, increasing capacity without a proportional increase in inference cost, at the cost of memory, routing complexity and more difficult [[ml/training-systems/parallelism|parallelism]]. Small dense overtrained models make the opposite tradeoff and are the simplest to serve.

### Data-side caveats

Token count is not a sufficient statistic for $D$. Deduplication affects results, since near-duplicates consume budget and encourage memorization. Mixture composition does too, because code, web and books scale differently and interact with downstream tasks. The supply of data is also finite.

[Muennighoff et al. (2023)](https://arxiv.org/abs/2305.16264) measured that repeating a fixed corpus for up to about 4 epochs performs almost as well as fresh data. Repetition still yields meaningful gains up to about 16 epochs, and returns diminish rapidly beyond that. The fits also assume a fixed data distribution. Improving data quality changes the constants themselves, which is why it can be worth more than additional parameters.

> [!warning] Scaling fits as interpolations
> The power-law fits hold over the measured range with the measured data distribution. Extrapolating orders of magnitude beyond the fitted runs, or applying the constants after a major change in data mixture or quality, is conjecture. Chinchilla was itself a correction to Kaplan's fit, and a refit did not reproduce its own published constants.

## A Practical Decision Order

Before a model is designed, the following questions should be answered.

1. What downstream decision consumes the model output?
2. Which invariances or constraints should the model obey?
3. Is training compute scarce, inference latency scarce, or labeled data scarce?
4. What kinds of errors are expensive?
5. What part of the data pipeline is policy-shaped, biased, or weakly labeled?

## Example: Translation

A translation model has:

- one fully observed source sequence
- one generated target sequence
- alignment between them

These properties correspond to an encoder-decoder architecture with cross-attention, which is the design of the original transformer.

## Example: Long-Context Language Modeling

A language model needs:

- causal dependence
- parallel training over positions
- long-range interaction

These requirements favor a decoder-only transformer over a plain RNN.

## Example: Small Scientific Dataset

When data is scarce and the structure is known, a smaller model with a stronger prior tends to generalize better than a large flexible one, because in that regime the dominant source of error is variance.

## Minimal PyTorch Spec

```python
from dataclasses import dataclass
import torch.nn as nn

@dataclass
class Spec:
    input_dim: int
    output_dim: int  # classes, regression targets, or vocabulary size
    task: str

def make_head_and_loss(spec: Spec) -> tuple[nn.Module, nn.Module]:
    head = nn.Linear(spec.input_dim, spec.output_dim)
    if spec.task == "classification":
        return head, nn.CrossEntropyLoss()
    if spec.task == "regression":
        return head, nn.MSELoss()
    if spec.task == "autoregressive":
        # logits at position t are scored against token t + 1
        return head, nn.CrossEntropyLoss()
    raise ValueError(spec.task)
```

The head is a linear map in all three cases. The interface fixes its output dimension and the loss before any choice of backbone is made.

## Failure Modes

- loss mismatched to the downstream objective
- architecture blind to known structure
- evaluation split not representative of deployment
- target leakage in preprocessing
- over-investing in parameter count when the bottleneck is noisy or biased data
- over-investing in architectural novelty when the bottleneck is compute or token budget

## Related Notes

- [[ml/deep-learning/neural-networks-from-scratch|Neural Networks from Scratch]]
- [[ml/deep-learning/decoder-only-transformers|Decoder-Only Transformers]]
- [[ml/deep-learning/convolutional-neural-networks|Convolutional Neural Networks]]
- [[ml/training-systems/parallelism|Parallelism]]
- [[ml/serving-systems/performance-modeling|Performance Modeling]]

## Sources

- [He et al. (2015), Deep Residual Learning for Image Recognition](https://arxiv.org/abs/1512.03385)
- [Vaswani et al. (2017), Attention Is All You Need](https://arxiv.org/abs/1706.03762)
- [Ioffe and Szegedy (2015), Batch Normalization](https://arxiv.org/abs/1502.03167)
- [Kaplan et al. (2020), Scaling Laws for Neural Language Models](https://arxiv.org/abs/2001.08361)
- [Hoffmann et al. (2022), Training Compute-Optimal Large Language Models](https://arxiv.org/abs/2203.15556)
- [Touvron et al. (2023), LLaMA: Open and Efficient Foundation Language Models](https://arxiv.org/abs/2302.13971)
- [Touvron et al. (2023), Llama 2: Open Foundation and Fine-Tuned Chat Models](https://arxiv.org/abs/2307.09288)
- [Muennighoff et al. (2023), Scaling Data-Constrained Language Models](https://arxiv.org/abs/2305.16264)
- [Besiroglu et al. (2024), Chinchilla Scaling: A replication attempt](https://arxiv.org/abs/2404.10102)
- [Porian et al. (2024), Resolving Discrepancies in Compute-Optimal Scaling of Language Models](https://arxiv.org/abs/2406.19146)
- [Srivastava et al. (2014), Dropout](https://www.cs.toronto.edu/~rsalakhu/papers/srivastava14a.pdf)
