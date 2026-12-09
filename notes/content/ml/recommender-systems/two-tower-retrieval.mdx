---
title: Two-Tower Retrieval
aliases:
  - /ml/recommender-systems/movielens-100k-two-tower-retrieval
  - /recc-sys/movielens-100k-two-tower-retrieval
category: Recommender Systems
tags:
  - recommender systems
  - retrieval
  - two-tower
  - embeddings
  - ann
  - candidate generation
date: 2026-07-31
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Two-tower retrieval as the first stage of large recommenders, the dot-product architecture and its training with sampled or in-batch softmax and the logQ correction, the choice of negatives, and the feature interactions it cannot express in return for approximate nearest-neighbor serving.
sources:
  - title: Covington, Adams, and Sargin (2016), Deep Neural Networks for YouTube Recommendations
    url: https://research.google.com/pubs/archive/45530.pdf
    type: paper
  - title: Huang et al. (2013), Learning Deep Structured Semantic Models for Web Search using Clickthrough Data
    url: https://dl.acm.org/doi/10.1145/2505515.2505665
    type: paper
  - title: Yi et al. (2019), Sampling-Bias-Corrected Neural Modeling for Large Corpus Item Recommendations
    url: https://research.google/pubs/sampling-bias-corrected-neural-modeling-for-large-corpus-item-recommendations/
    type: paper
  - title: Huang et al. (2020), Embedding-based Retrieval in Facebook Search
    url: https://arxiv.org/abs/2006.11632
    type: paper
  - title: Malkov and Yashunin (2020), Efficient and Robust Approximate Nearest Neighbor Search Using Hierarchical Navigable Small World Graphs
    url: https://doi.org/10.1109/TPAMI.2018.2889473
    type: paper
---

Two-tower retrieval is a candidate-generation architecture with two encoders. One tower maps the user or query to an embedding, the other maps each item to an embedding in the same space, and the retrieval score is a similarity between the two embeddings, typically their dot product.

The score depends on the user and the item only through embeddings computed separately, so it cannot represent interactions between user features and item features. In return, the item embeddings can be computed offline and indexed for approximate nearest-neighbor (ANN) search, and the cost of serving a request grows sublinearly with the size of the catalog. YouTube's candidate generator ([Covington et al. 2016](https://research.google.com/pubs/archive/45530.pdf)) is one deployed instance. When each tower is only an embedding lookup by ID, the model is matrix factorization.

## The Basic Form

Let $f(u)$ be the user embedding and $g(i)$ the item embedding, both in $\mathbb{R}^d$. Retrieval uses

$$
s(u,i) = f(u)^\top g(i)
$$

or cosine similarity, which is the dot product of the normalized vectors. Both towers are learned jointly from historical interactions. At serving time the item embeddings are precomputed and indexed, and each request requires three steps:

1. evaluate the user tower once to get $f(u)$
2. query the ANN index with $f(u)$
3. return the top $k$ items

For a catalog of $10^7$ items and $d = 64$, an exhaustive scan costs $6.4 \times 10^8$ multiply-adds per request. A graph index such as HNSW ([Malkov and Yashunin 2020](https://doi.org/10.1109/TPAMI.2018.2889473)) visits a small subset of the items, with query cost growing roughly logarithmically in catalog size, at the price of sometimes missing items of the exact top $k$.

```mermaid
flowchart TD
    subgraph UT["User tower (online)"]
        UF["User features<br/>history, queries, context"] --> UE["Encoder f"]
        UE --> UV["User embedding f(u)"]
    end

    subgraph IT["Item tower (offline)"]
        IF["Item features<br/>ID, metadata, content"] --> IE["Encoder g"]
        IE --> IV["Item embeddings g(i)"]
    end

    IV -->|precompute and index| ANN["ANN index"]
    UV -->|"dot product f(u)·g(i)"| ANN
    ANN --> K["Top-k candidates"]

    style UT fill:#e3f2fd,stroke:#1565c0
    style IT fill:#e8f5e9,stroke:#2e7d32
```

If the item tower read user features, or the user tower read item features, the item embeddings could no longer be computed ahead of the request, and each request would need one model evaluation per candidate, as a ranker does.

## Training

Training treats each logged interaction $(u, i^+)$ as a positive and scores it against a set $N$ of negative items with a softmax cross-entropy loss:

$$
\mathcal{L}(u, i^+) = -\log \frac{e^{s(u,i^+)}}{\sum_{j \in \{i^+\} \cup N} e^{s(u,j)}}
$$

The model learns an embedding space in which items a user interacts with lie near that user's vector. The objective has two common readings.

**Softmax view.** Covington et al. pose candidate generation as extreme multiclass classification over millions of videos: predict the next watch. They sample several thousand negatives and correct for the sampling with importance weighting, reporting a speedup of more than 100 times over the full softmax.

**Contrastive view.** DSSM ([Huang et al. 2013](https://dl.acm.org/doi/10.1145/2505515.2505665)) scores a query against documents by cosine similarity and trains on each clicked document against four randomly selected unclicked ones. This is the same loss with $|N| = 4$.

**In-batch negatives.** The other positives in the same mini-batch give each example $B-1$ negatives whose embeddings are already computed. Batch items are drawn in proportion to their frequency in the logs, so popular items appear as negatives far more often than under uniform sampling and are pushed down too hard. [Yi et al. (2019)](https://research.google/pubs/sampling-bias-corrected-neural-modeling-for-large-corpus-item-recommendations/) correct this by subtracting the log of each item's sampling probability $p_j$ from its logit, $s^c(u,j) = s(u,j) - \log p_j$, with $p_j$ estimated from the stream of training data.

## Feature Design

The user tower typically reads recent interactions, search queries, locale, and device and time context. The item tower reads the item ID, metadata, text, image or audio features, and creator or taxonomy information; content features let it embed a new item that has no interactions yet.

Features that depend jointly on the user and the item, such as whether the user has watched this creator before, cannot enter either tower and belong in the ranking stage.

## What It Gives Up

All information about a user-item pair passes through two $d$-dimensional vectors and one inner product, so the score cannot express arbitrary feature crosses. Consequently:

- memorized exceptions that a cross feature would capture are difficult to represent
- the scores are poorly calibrated as probabilities
- business constraints are awkward to encode
- exposure balancing and multi-objective tradeoffs are deferred to later stages

A separate, more expressive model such as [[ml/recommender-systems/wide-and-deep|Wide and Deep]] does the final ranking.

## Choosing Negatives

Uniform random negatives teach the embeddings to separate a watched item from random catalog items, but not one plausible item from another. Harder negatives address this:

- the highest-scoring other positives within the batch (online hard negative mining)
- items ranked high by a previous model but not engaged with
- items shown to the user and not clicked
- semantically close items

Harder is not monotonically better. For Facebook Search, [Huang et al. (2020)](https://arxiv.org/abs/2006.11632) report that using non-clicked impressions as the negatives cost an absolute 55% of recall for people search relative to random negatives, and that hard negatives alone did not outperform random ones. Their best offline hard negatives came from ranks 101 to 500 of a previous model, mixed with easy negatives at up to 100 easy per hard one.

> [!warning] Very hard negatives become false negatives
> Items that are semantically close to the positive, or shown and skipped, are often items the user would have liked had they noticed them. Training against them as negatives pushes apart pairs that should stay close. Retrieval is also served against the whole catalog, so a model trained only on near misses sees negatives unlike those it meets at serving time.

## How It Fits the Pipeline

Two-tower retrieval does not determine the final order of results, and its objective is recall: an effective retrieval stage returns most of the items the ranker would place highly while staying within the latency budget. The top $k$ depends only on the order of the scores, so calibration does not affect it. The relevant measures are candidate recall, diversity of candidate sources and coverage of the tail of the catalog ([[ml/recommender-systems/retrieval-and-ranking|Retrieval and Ranking]]).

## Executable Experiment

The companion notebook turns MovieLens 100K ratings of at least 4 into implicit positives and holds out each user's last positive. Both towers are 64-dimensional ID embeddings with bias terms (matrix factorization), trained with pointwise binary cross-entropy against one uniform random negative per positive rather than the softmax above. It reaches a Recall@10 of 0.041 on the held-out items, against under 0.01 for a random ordering, and lists the nearest items to Star Wars (1977) in the learned space.

[Run the MovieLens two-tower experiment](/ml/recommender-systems/movielens-100k-two-tower-retrieval.ipynb)

## When Not to Use It

A two-tower model is poorly suited to applications that require slate-level reasoning or precise feature interactions. If the catalog is small enough to score directly with a richer model, or if every decision depends on inventory, auction dynamics or complex constraints, the accuracy lost to the tower decomposition may outweigh its reduction in serving cost.

## Related Notes

- [[ml/recommender-systems/retrieval-and-ranking|Retrieval and Ranking]]
- [[ml/recommender-systems/deep-neural-networks-for-youtube-recommendations|Deep Neural Networks for YouTube Recommendations]]
- [[ml/recommender-systems/ranking-objectives|Ranking Objectives]]
- [[ml/recommender-systems/wide-and-deep|Wide and Deep]]
- [[ml/nlp/reading/information-retrieval|Information Retrieval]] (bi-encoders, the same architecture for text search)

## Sources

- [Covington, Adams, and Sargin (2016), Deep Neural Networks for YouTube Recommendations](https://research.google.com/pubs/archive/45530.pdf)
- [Huang et al. (2013), Learning Deep Structured Semantic Models for Web Search using Clickthrough Data](https://dl.acm.org/doi/10.1145/2505515.2505665)
- [Yi et al. (2019), Sampling-Bias-Corrected Neural Modeling for Large Corpus Item Recommendations](https://research.google/pubs/sampling-bias-corrected-neural-modeling-for-large-corpus-item-recommendations/)
- [Huang et al. (2020), Embedding-based Retrieval in Facebook Search](https://arxiv.org/abs/2006.11632)
- [Malkov and Yashunin (2020), Efficient and Robust Approximate Nearest Neighbor Search Using Hierarchical Navigable Small World Graphs](https://doi.org/10.1109/TPAMI.2018.2889473)
