---
title: Sequential and Graph Recommenders
category: Recommender Systems
tags:
  - recommender systems
  - sequential recommendation
  - graph recommenders
  - implicit feedback
  - exposure bias
  - transformers
  - gnn
date: 2026-07-31
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: How recommenders exploit order and graph structure, from self-attentive sequence models to graph-based embedding propagation.
sources:
  - title: Kang and McAuley (2018), Self-Attentive Sequential Recommendation
    url: https://arxiv.org/pdf/1808.09781
    type: paper
  - title: Sun et al. (2019), BERT4Rec
    url: https://arxiv.org/abs/1904.06690
    type: paper
  - title: Ying et al. (2018), PinSage
    url: https://cs.stanford.edu/people/jure/pubs/pinsage-kdd18.pdf
    type: paper
  - title: He et al. (2020), LightGCN
    url: https://arxiv.org/abs/2002.02126
    type: paper
  - title: Petrov and Macdonald (2022), BERT4Rec replicability study
    url: https://arxiv.org/abs/2207.07483
    type: paper
  - title: Klenitskiy and Vasilev (2023), Turning Dross Into Gold Loss
    url: https://arxiv.org/abs/2309.07602
    type: paper
  - title: Krichene and Rendle (2020), On Sampled Metrics
    url: https://arxiv.org/abs/1912.02263
    type: paper
---

Sequential recommenders model a user's history as an ordered sequence of interactions and predict the next interaction from it. Graph recommenders model the user-item log as a graph and compute user and item representations by propagating information over graph neighborhoods.

Plain collaborative filtering treats user history as an unordered bag and so discards two signals that these models use:

- **order**: what happened recently and in what sequence
- **structure**: which users and items sit near each other in the interaction graph

## Sequential Recommendation

A user's next action depends on more than the multiset of items the user consumed. Recency and session context affect it, and the same item can indicate different intents depending on the items that immediately preceded it.

If a user watched:

1. "intro to transformers"
2. "attention is all you need explained"
3. "kv cache implementation"

the next relevant item is probably another video on transformer inference. A bag-of-items model such as the [[ml/recommender-systems/deep-neural-networks-for-youtube-recommendations|YouTube candidate generator]] sees the same input whether these videos came last or were scattered across a month of unrelated clicks.

## SASRec

SASRec ([Kang and McAuley, 2018](https://arxiv.org/pdf/1808.09781)) applies causal self-attention, as in [[ml/deep-learning/decoder-only-transformers|decoder-only transformers]], to a user's last $n$ items. Each position gets an item embedding plus a learned position embedding, and position $t$ attends only to positions $1, \dots, t$. The output $h_t$ scores candidate item $j$ as $h_t^\top m_j$, where $m_j$ is the input embedding of $j$. Training predicts the next item at every position, with binary cross-entropy against one sampled negative item per position.

In the paper's attention visualizations the model attends mainly to recent items on the sparse Amazon Beauty data and further back on the denser MovieLens-1M. The paper also reports epoch times more than ten times shorter than the CNN and RNN baselines on MovieLens-1M, because attention over all positions is computed in parallel while an RNN steps through the sequence.

## BERT4Rec

BERT4Rec ([Sun et al., 2019](https://arxiv.org/abs/1904.06690)) uses a bidirectional Transformer with a Cloze-style masked-item objective. Training replaces a fraction $\rho$ of each sequence with a `[mask]` token and predicts each masked item with a softmax over the catalog, using both left and right context. At test time a `[mask]` token is appended to the end of the history and its prediction is the recommendation.

The model is thus a denoising model of the sequence, and only the appended mask matches the next-item task. Its advantage over SASRec does not replicate consistently. It led in 64% of 134 published comparisons, and its original implementation underfits at the default training length ([Petrov and Macdonald, 2022](https://arxiv.org/abs/2207.07483)). SASRec trained with BERT4Rec's full-softmax loss matched or outperformed it on four of five datasets and trained faster ([Klenitskiy and Vasilev, 2023](https://arxiv.org/abs/2309.07602)), which points to the loss, more than bidirectional context, as the source of the gap.

## Where Sequence Models Help

Sequence-aware recommenders help when:

- user intent changes quickly
- sessions have local coherence
- recency matters more than long-run taste
- item transitions themselves carry signal

These conditions hold on media, shopping, and short-session surfaces, where the immediately preceding interaction is often the strongest available feature.

## What They Do Not Solve

Sequence models share the general problems of recommender systems:

- [[ml/recommender-systems/bias-and-marketplace-effects|exposure bias]] in the logs
- cold start for fresh items
- weak supervision from [[ml/recommender-systems/ranking-objectives|implicit feedback]]
- catalog constraints that the model itself does not represent

Their results also depend on sessionization, truncation length, and negative sampling. Both papers above also rank each held-out item against only 100 sampled negatives, and such sampled metrics can order two models differently from the full-catalog metric ([Krichene and Rendle, 2020](https://arxiv.org/abs/1912.02263)).

## Graph Recommenders

The user-item log is also a graph. Users connect to items through interactions, items connect indirectly through shared audiences, and boards, creators, or taxonomies may add more edges. Graph recommenders propagate information over these neighborhoods in addition to using direct features or sequence order.

## PinSage

PinSage ([Ying et al., 2018](https://cs.stanford.edu/people/jure/pubs/pinsage-kdd18.pdf)) is a graph convolutional network deployed at Pinterest on a bipartite graph of about 2 billion pins and 1 billion boards. Each pin starts from visual and text features. Its neighborhood is the 50 nodes most often visited by short random walks from it, and each of two convolution layers takes a mean of neighbor representations weighted by those visit counts. The sampled neighborhood bounds the cost of a convolution regardless of node degree. Embeddings for all pins are computed offline with MapReduce, and related pins are served by nearest-neighbor search over them.

## LightGCN

LightGCN ([He et al., 2020](https://arxiv.org/abs/2002.02126)) simplifies graph convolution for collaborative filtering. It removes the feature transformations and nonlinear activations that earlier GCN recommenders such as NGCF carried over from node classification. What remains is a normalized sum over neighbors. With $N_u$ the items user $u$ interacted with and $N_i$ the users who interacted with item $i$,

$$
e_u^{(k+1)} = \sum_{i \in N_u} \frac{1}{\sqrt{|N_u|}\sqrt{|N_i|}}\, e_i^{(k)},
$$

and symmetrically for items. The final embedding averages the $K+1$ layers,

$$
e_u = \frac{1}{K+1}\sum_{k=0}^{K} e_u^{(k)},
$$

and the score is $e_u^\top e_i$. The only trainable parameters are the layer-0 embeddings, as many as in matrix factorization, trained with the [[ml/recommender-systems/ranking-objectives|BPR loss]].

The normalization down-weights popular neighbors. For a user with two items, one consumed by 2 users and one by 50, the weights are $1/(\sqrt{2}\sqrt{2}) = 0.5$ and $1/(\sqrt{2}\sqrt{50}) = 0.1$. After two layers the user embedding also includes other users who share those items, a signal that matrix factorization learns only indirectly through the loss.

The paper reports about **16% relative improvement on average** over NGCF under the same setting.

> [!quote] The ablation finding
> "We empirically find that the two most common designs in GCNs -- feature transformation and nonlinear activation -- contribute little to the performance of collaborative filtering. Even worse, including them adds to the difficulty of training and degrades recommendation performance."
> — [He et al. (2020), LightGCN](https://arxiv.org/abs/2002.02126), abstract

## Sequence Versus Graph

| Signal type | Best question it answers |
| --- | --- |
| Sequential model | What is this user likely to do next, given recent behavior? |
| Graph model | Which users and items occupy nearby regions of the interaction graph? |

## Where They Fit in a System

In a [[ml/recommender-systems/retrieval-and-ranking|staged retrieval-and-ranking pipeline]], retrieval can use graph-derived item embeddings with nearest-neighbor search, as PinSage does and [[ml/recommender-systems/two-tower-retrieval|two-tower retrieval]] does with learned encoders. Ranking can use sequence encoders over recent activity, and feature pipelines can expose both graph and sequence summaries to later models.

## Related Notes

- [[ml/recommender-systems/recommender-systems|Recommender Systems]]
- [[ml/recommender-systems/two-tower-retrieval|Two-Tower Retrieval]]
- [[ml/recommender-systems/bias-and-marketplace-effects|Bias, Marketplace Effects, and Counterfactual Evaluation]]
- [[ml/serving-systems/sparsity-notes|Faster Causal Self Attention]]

## Sources

- [Kang and McAuley (2018), Self-Attentive Sequential Recommendation](https://arxiv.org/pdf/1808.09781)
- [Sun et al. (2019), BERT4Rec](https://arxiv.org/abs/1904.06690)
- [Petrov and Macdonald (2022), BERT4Rec replicability study](https://arxiv.org/abs/2207.07483)
- [Klenitskiy and Vasilev (2023), Turning Dross Into Gold Loss](https://arxiv.org/abs/2309.07602)
- [Krichene and Rendle (2020), On Sampled Metrics](https://arxiv.org/abs/1912.02263)
- [Ying et al. (2018), PinSage](https://cs.stanford.edu/people/jure/pubs/pinsage-kdd18.pdf)
- [He et al. (2020), LightGCN](https://arxiv.org/abs/2002.02126)
