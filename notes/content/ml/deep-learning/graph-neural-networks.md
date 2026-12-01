---
title: Graph Neural Networks
category: Deep Learning
tags:
  - deep learning
  - graph neural networks
  - gnn
  - message passing
  - gcn
date: 2026-07-31
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: The message-passing formulation of graph neural networks, the update equations of GCN and GAT, how each weights a neighborhood, and the limits of neighborhood averaging.
sources:
  - title: Kipf and Welling (2016), Semi-Supervised Classification with Graph Convolutional Networks
    url: https://arxiv.org/abs/1609.02907
    type: paper
  - title: Velickovic et al. (2017), Graph Attention Networks
    url: https://arxiv.org/abs/1710.10903
    type: paper
  - title: Li, Han and Wu (2018), Deeper Insights into Graph Convolutional Networks
    url: https://arxiv.org/abs/1801.07606
    type: paper
  - title: Alon and Yahav (2021), On the Bottleneck of Graph Neural Networks
    url: https://arxiv.org/abs/2006.05205
    type: paper
  - title: LINQS Cora Dataset
    url: https://linqs-data.soe.ucsc.edu/public/lbc/cora.tgz
    type: dataset
---

A graph neural network (GNN) is a neural network that computes a representation of each node of a graph by repeatedly aggregating the representations of the node's neighbors.

Graph data has neither the fixed left-to-right order of a sequence nor the regular lattice of an image, so the layers of recurrent and convolutional networks do not apply to it directly. A GNN instead defines each layer over node neighborhoods.

## Message Passing View

A generic message-passing layer updates node $i$ by aggregating over its neighbors:

$$
h_i^{(\ell+1)}
=
\operatorname{UPDATE}^{(\ell)}
\left(
h_i^{(\ell)},
\operatorname{AGG}^{(\ell)}
\left(
\{
\operatorname{MSG}^{(\ell)}(h_i^{(\ell)}, h_j^{(\ell)}, e_{ij})
:
j \in \mathcal{N}(i)
\}
\right)
\right)
$$

Here $e_{ij}$ holds optional edge features. Neighbors have no order, so AGG must be permutation-invariant: a sum, mean or maximum. Many named architectures, including the [message passing neural networks](https://arxiv.org/abs/1704.01212) this template comes from, are concrete choices of `MSG`, `AGG`, and `UPDATE`.

```mermaid
flowchart TD
    j1["h_j1"] -- "MSG" --> agg["AGG over neighbors"]
    j2["h_j2"] -- "MSG" --> agg
    j3["h_j3"] -- "MSG" --> agg
    agg --> upd["UPDATE"]
    hi["h_i, current layer"] --> upd
    upd --> hnext["h_i, next layer"]
```

Each layer moves information one hop, so $L$ layers give each node a receptive field of its $L$-hop neighborhood, the graph analogue of stacking [[ml/deep-learning/convolutional-neural-networks|convolutions]].

> [!tip] GCN and GAT differ only in how AGG weighs neighbors
> Both send the message $W h_j$, sum the messages with weights, and apply a nonlinearity. GCN fixes the weights from graph structure: neighbor $j$ of node $i$ contributes with weight $1/\sqrt{\tilde{d}_i \tilde{d}_j}$, determined entirely by degrees. GAT learns the weights: $\alpha_{ij}$ comes from an attention score over the node features themselves.

## GCN from Spectral Approximation

Kipf and Welling motivate GCN as a localized first-order approximation to spectral graph convolutions, filters defined through the eigenvectors of the normalized Laplacian $I - D^{-1/2} A D^{-1/2}$ ($A$ is the adjacency matrix, $D$ the degree matrix). Truncating a Chebyshev expansion of the filter at first order, setting the largest Laplacian eigenvalue to 2, and tying the two coefficients leaves one parameter:

$$
g_\theta \star x \approx \theta \left(I + D^{-1/2} A D^{-1/2}\right) x .
$$

This operator has eigenvalues in $[0, 2]$, so repeating it across layers can cause numerical instability and exploding or vanishing gradients. The paper's **renormalization trick** replaces it with $\tilde{D}^{-1/2}\tilde{A}\tilde{D}^{-1/2}$, where $\tilde{A} = A + I$ adds self-loops and $\tilde{D}_{ii} = \sum_j \tilde{A}_{ij}$ is the corresponding degree matrix. With a weight matrix in place of $\theta$, the propagation rule is

$$
H^{(\ell+1)}
=
\sigma\left(
\tilde{D}^{-1/2}\tilde{A}\tilde{D}^{-1/2}
H^{(\ell)}W^{(\ell)}
\right)
$$

## Interpretation of the GCN Layer

The GCN update decomposes into three steps:

1. add each node to its own neighborhood
2. take a degree-weighted sum of the neighborhood's features
3. apply a learned linear map, shared by all nodes

On the path graph $1 - 2 - 3$, the self-loop degrees are $\tilde{d} = (2, 3, 2)$ and

$$
\tilde{D}^{-1/2}\tilde{A}\tilde{D}^{-1/2}
\approx
\begin{pmatrix}
0.50 & 0.41 & 0 \\
0.41 & 0.33 & 0.41 \\
0 & 0.41 & 0.50
\end{pmatrix},
$$

with $0.41 \approx 1/\sqrt{2 \cdot 3}$. The rows sum to $0.91$, $1.15$ and $0.91$, so the layer is not an average; a weight shrinks with neighbor degree and never depends on features.

```python
import numpy as np

def gcn_layer(A, H, W):
    A_hat = A + np.eye(A.shape[0], dtype=A.dtype)
    d_inv_sqrt = A_hat.sum(axis=1) ** -0.5
    A_norm = d_inv_sqrt[:, None] * A_hat * d_inv_sqrt[None, :]
    return np.maximum(0.0, A_norm @ H @ W)
```

## Datasets and Setting

The paper evaluates semi-supervised node classification on the citation networks Cora, Citeseer and Pubmed (20 labels per class) and the knowledge graph NELL. On Cora a two-layer GCN reaches 81.5% test accuracy; a multilayer perceptron (MLP) that ignores edges reaches 55.1%.

## Executable Cora Experiment

The companion notebook trains a sparse PyTorch GCN on the LINQS Cora archive beside a feature-only MLP and a GCN whose edge destinations are shuffled. On its own 20-per-class split, over five seeds (mean $\pm$ standard deviation), the GCN reached $77.3 \pm 0.8\%$ test accuracy and the MLP $54.3 \pm 2.8\%$. Shuffling cut the share of citations whose endpoints share a topic from 81.4% to 17.1%, and the GCN fell to $19.5 \pm 2.2\%$, below the MLP.

[Run the Cora node-classification experiment](/ml/deep-learning/graph-neural-networks.ipynb)

## GAT

Velickovic et al. replace the degree weights with learned [[ml/deep-learning/decoder-only-transformers#Scaled Dot-Product Self-Attention|attention]] over graph edges. The unnormalized score is

$$
e_{ij}
=
\operatorname{LeakyReLU}
\left(
\vec{a}^{\,T}
[W\vec{h}_i \,\|\, W\vec{h}_j]
\right)
$$

where $\|$ is concatenation, $\vec{a}$ is a learned vector, and the LeakyReLU has negative slope 0.2. Scores are normalized over the neighborhood,

$$
\alpha_{ij}
=
\operatorname{softmax}_j(e_{ij})
=
\frac{\exp(e_{ij})}{\sum_{k \in \mathcal{N}_i}\exp(e_{ik})}
$$

and the node update is

$$
\vec{h}'_i
=
\sigma\left(
\sum_{j \in \mathcal{N}_i}
\alpha_{ij}W\vec{h}_j
\right).
$$

$\mathcal{N}_i$ includes $i$, like the GCN self-loop. To stabilize learning, GAT runs several independent attention heads, concatenating their outputs in hidden layers and averaging them at the output layer.

The coefficients are computed per edge from features, so the layer needs no eigendecomposition or upfront access to the whole graph and applies to graphs unseen in training, as in the paper's protein-protein interaction benchmark. GAT reports $83.0 \pm 0.7\%$ on Cora against 81.5% for GCN.

## Common Failure Modes

- **Oversmoothing.** A GCN layer is a form of Laplacian smoothing ([Li, Han and Wu](https://arxiv.org/abs/1801.07606)), and many stacked layers make the representations within a connected component converge.
- **Oversquashing.** The $L$-hop neighborhood can grow exponentially with $L$ but must fit in one fixed-size vector, which hinders tasks that depend on distant nodes ([Alon and Yahav](https://arxiv.org/abs/2006.05205)).
- **Heterophily.** When neighbors tend to have different labels, aggregation blends classes; the shuffled graph is an extreme case.
- **Weak node features.** Aggregation only redistributes the information the features carry.

> [!warning] Depth and oversmoothing
> The renormalized operator is similar to the row-stochastic matrix $\tilde{D}^{-1}\tilde{A}$, so its eigenvalues lie in $[-1, 1]$. On a connected component, the eigenvalue 1 has eigenvector $\sqrt{\tilde{d}}$, and the self-loops keep every other eigenvalue strictly inside $(-1, 1)$. Without weights and nonlinearities, repeated application therefore drives the row of node $i$ toward $\sqrt{\tilde{d}_i}$ times a vector shared by its whole connected component, so nodes become indistinguishable up to scale. On the path graph above, the limiting row of node 2 is $\sqrt{3/2} \approx 1.22$ times that of nodes 1 and 3.
>
> Kipf and Welling report (Appendix B) that on the citation datasets the best results come from 2- or 3-layer models, and that models deeper than 7 layers are difficult to train without residual connections. The notebook's GCN has two layers.

GCN and GAT do not address all of these problems. They establish two designs for neighborhood aggregation: fixed, degree-normalized mixing and learned, attention-weighted mixing.

## Related Notes

- [[ml/deep-learning/modeling-architecture-and-data|Modeling, Architecture, and Data]]
- [[ml/recommender-systems/sequential-recommendation|Sequential and Graph Recommenders]]

## Sources

- [Kipf and Welling (2016), Semi-Supervised Classification with Graph Convolutional Networks](https://arxiv.org/abs/1609.02907)
- [Velickovic et al. (2017), Graph Attention Networks](https://arxiv.org/abs/1710.10903)
- [Li, Han and Wu (2018), Deeper Insights into Graph Convolutional Networks](https://arxiv.org/abs/1801.07606)
- [Alon and Yahav (2021), On the Bottleneck of Graph Neural Networks](https://arxiv.org/abs/2006.05205)
- [LINQS Cora dataset](https://linqs-data.soe.ucsc.edu/public/lbc/cora.tgz)
