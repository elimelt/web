---
title: Recommender Systems
aliases:
  - recc-sys/reccomender-systems
category: Recommender Systems
tags:
  - recommender systems
  - collaborative filtering
  - matrix factorization
  - implicit feedback
  - bpr
  - personalization
  - ranking
  - selection bias
  - exposure bias
  - counterfactual evaluation
  - ads
  - candidate generation
  - wide and deep
date: 2025-04-27
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: The recommendation problem and its recurring components, from explicit and implicit feedback and simple baselines through latent-factor models and ranking objectives to the multi-stage production pipelines used at scale and the gap between offline and online evaluation.
sources:
  - title: Koren, Bell, and Volinsky (2009), Matrix Factorization Techniques for Recommender Systems
    url: https://doi.org/10.1109/MC.2009.263
    type: paper
  - title: Hu, Koren, and Volinsky (2008), Collaborative Filtering for Implicit Feedback Datasets
    url: https://yifanhu.net/PUB/cf.pdf
    type: paper
  - title: Rendle et al. (2009), BPR
    url: https://arxiv.org/pdf/1205.2618
    type: paper
  - title: Bennett and Lanning (2007), The Netflix Prize
    url: https://www.cs.uic.edu/~liub/KDD-cup-2007/proceedings/The-Netflix-Prize-Bennett.pdf
    type: paper
  - title: Covington, Adams, and Sargin (2016), Deep Neural Networks for YouTube Recommendations
    url: https://research.google.com/pubs/archive/45530.pdf
    type: paper
  - title: Ferrari Dacrema, Cremonesi, and Jannach (2019), Are We Really Making Much Progress?
    url: https://arxiv.org/abs/1907.06902
    type: paper
---

A recommender system determines, for a user $u$, which items $i$ of a catalog to expose and in what order, given records of past interactions and features of users and items. Its training data is sparse, since each user interacts with a small fraction of the catalog, and it is shaped by the exposure decisions of earlier versions of the system.

Several components recur across implementations: sparse supervision from implicit feedback, latent structure in the user-item interaction matrix, the decomposition of serving into retrieval and ranking stages, and the mismatch between offline logs and online behavior.

## The Core Problem

In its simplest form, the recommendation problem is the question

> given user $u$, which items $i$ should appear near the top of the list?

Four properties of the data make it difficult:

- Users interact with a small fraction of the catalog. The [Netflix Prize](https://www.cs.uic.edu/~liub/KDD-cup-2007/proceedings/The-Netflix-Prize-Bennett.pdf) data holds about 100 million ratings from 480,189 users on 17,770 movies, so about 1.2% of the 8.5 billion user-movie cells are filled.
- Missing interactions are ambiguous.
- Preferences drift over time.
- Exposure shapes future data, since users interact only with what they were shown.

## Signals: Explicit Versus Implicit

Explicit feedback consists of ratings, thumbs-up events and stated preferences. It states preference directly, and few users provide it.

Implicit feedback consists of clicks, purchases, watches, dwell time and skips. It is abundant and weak. The absence of an interaction does not imply dislike; often the item was never exposed.

The meaning of these labels, treated in [[ml/recommender-systems/ranking-objectives|ranking objectives and implicit feedback]], must be settled before a model family is chosen.

## Baselines Still Matter

Simple recommenders are robust and inexpensive to compute.

- **Popularity**: recommend the most popular items.
- **Recent popularity**: the same, restricted to a recent time window.
- **Item-item co-occurrence**: recommend items often consumed together with what the user already consumed.

These baselines also serve as reference points. Of 18 recent neural recommenders that [Ferrari Dacrema, Cremonesi, and Jannach (2019)](https://arxiv.org/abs/1907.06902) tried to reproduce, 7 could be reproduced with reasonable effort, and 6 of those were often outperformed by tuned nearest-neighbor or graph-based heuristics. A new model that does not outperform such a baseline points to an error in the model or in the evaluation setup.

## Latent Factor Models

Matrix factorization became a widely used collaborative-filtering model through the Netflix Prize ([Koren, Bell, and Volinsky 2009](https://doi.org/10.1109/MC.2009.263)) because it reduces a large sparse table to a low-dimensional geometric problem.

User $u$ and item $i$ are represented by vectors $x_u, y_i \in \mathbb{R}^k$ and scored with

$$
\hat{r}_{ui} = x_u^\top y_i
$$

In place of a free score for every pair, the model learns a compact representation of user tastes and item attributes, which works when interactions have low-dimensional structure. On the Netflix data with $k = 50$, it has $(480{,}189 + 17{,}770) \times 50 \approx 25$ million parameters for 8.5 billion cells.

For explicit feedback, the objective is regularized squared error over the set $\kappa$ of observed $(u, i)$ pairs only,

$$
\begin{aligned}
\min_{x_*, y_*} &\sum_{(u,i) \in \kappa} (r_{ui} - x_u^\top y_i)^2 \\
&+ \lambda \left(\sum_u \lVert x_u \rVert^2 + \sum_i \lVert y_i \rVert^2 \right),
\end{aligned}
$$

usually with a global mean and user and item biases added to the score, $\hat{r}_{ui} = \mu + b_u + b_i + x_u^\top y_i$.

For implicit feedback, [Hu, Koren, and Volinsky (2008)](https://yifanhu.net/PUB/cf.pdf) split each raw count $r_{ui}$, such as how often a user watched a show, into a binary preference $p_{ui} = 1$ if $r_{ui} > 0$ and $0$ otherwise, and a confidence $c_{ui} = 1 + \alpha r_{ui}$, then minimize

$$
\begin{aligned}
\min_{x_*, y_*} &\sum_{u,i} c_{ui}(p_{ui} - x_u^\top y_i)^2 \\
&+ \lambda \left(\sum_u \lVert x_u \rVert^2 + \sum_i \lVert y_i \rVert^2 \right).
\end{aligned}
$$

The sum runs over all user-item pairs, observed or not. Unobserved pairs become low-confidence zeros instead of negatives of equal weight. With the paper's $\alpha = 40$, a show watched 3 times has $c_{ui} = 121$, while each unwatched show has weight 1. [[ml/recommender-systems/ranking-objectives#Confidence-Weighted Matrix Factorization|Confidence-weighted matrix factorization]] covers how alternating least squares fits this dense objective in time linear in the number of observed pairs.

## Ranking and Prediction

Much of recommendation concerns the ordering of items more than the estimation of ratings. BPR and RankNet train on preferences between pairs of items, and LambdaRank and LambdaMART weight those pairs by their effect on a list metric such as NDCG. If the product shows only a top-$k$ list, the relative order can matter more than absolute calibration.

No single objective is correct in every case. Ads systems require calibrated click probabilities because the auction multiplies the predicted probability by the bid, as in [[ml/recommender-systems/predicting-clicks-on-ads-at-facebook|Facebook's CTR model]], while media feeds depend more on top-of-list order. The loss is chosen according to the downstream consumer of the score.

## The Multi-Stage Pipeline

Large-catalog recommenders are built as staged systems:

1. retrieve a candidate set
2. rank the candidates with a richer model
3. apply filters or business constraints

In [[ml/recommender-systems/deep-neural-networks-for-youtube-recommendations|YouTube's 2016 system]], candidate generation reduces millions of videos to hundreds, and the ranker, which uses hundreds of features per candidate, orders those for display. The staging follows from the cost of scoring a large catalog with a rich model within a tight latency budget.

[[ml/recommender-systems/retrieval-and-ranking|Retrieval and Ranking]] describes the division of work between the stages. [[ml/recommender-systems/two-tower-retrieval|Two-Tower Retrieval]] describes a common retrieval architecture. [[ml/recommender-systems/wide-and-deep|Wide and Deep]] is a ranking-stage example of combining sparse and dense features once the candidate set is small enough.

## Beyond Bags of Interactions

Basic matrix factorization discards the order of interactions and the structure of the interaction graph. Many later recommenders model one or both.

- **Sequential models** capture short-horizon intent and recency.
- **Graph models** propagate signal across the user-item interaction graph and related structures.

These models are described in [[ml/recommender-systems/sequential-recommendation|Sequential and Graph Recommenders]].

## Offline and Online Evaluation

Offline accuracy is useful but can mislead. The training and evaluation logs come from an earlier policy that determined what users saw, which creates exposure bias and feedback loops. A model can score well offline by reproducing the omissions of the current policy and then perform poorly online.

Production systems therefore rely on:

- randomized logging
- exploration
- counterfactual evaluation
- A/B tests on actual business metrics

These methods are treated in [[ml/recommender-systems/bias-and-marketplace-effects|Bias, Marketplace Effects, and Counterfactual Evaluation]].

## Components of a Production Recommender

A production recommender typically combines:

- a retrieval system for recall
- a ranker for precision
- a logging policy that decides what can be learned next
- a marketplace allocator, whether or not it is designed as one

Because recommendation controls exposure, it allocates attention among items and producers in addition to predicting user preferences.

## Related Notes

- [[ml/recommender-systems/reading-guide|Recommender Systems Reading Guide]]
- [[ml/recommender-systems/ranking-objectives|Ranking Objectives and Implicit Feedback]]
- [[ml/recommender-systems/retrieval-and-ranking|Retrieval and Ranking]]
- [[ml/recommender-systems/sequential-recommendation|Sequential and Graph Recommenders]]
- [[ml/recommender-systems/bias-and-marketplace-effects|Bias, Marketplace Effects, and Counterfactual Evaluation]]
- [[ml/recommender-systems/two-tower-retrieval|Two-Tower Retrieval and the MovieLens 100K experiment]]

## Sources

- [Bennett and Lanning (2007), The Netflix Prize](https://www.cs.uic.edu/~liub/KDD-cup-2007/proceedings/The-Netflix-Prize-Bennett.pdf)
- [Koren, Bell, and Volinsky (2009), Matrix Factorization Techniques for Recommender Systems](https://doi.org/10.1109/MC.2009.263)
- [Hu, Koren, and Volinsky (2008), Collaborative Filtering for Implicit Feedback Datasets](https://yifanhu.net/PUB/cf.pdf)
- [Rendle et al. (2009), BPR: Bayesian Personalized Ranking from Implicit Feedback](https://arxiv.org/pdf/1205.2618)
- [Covington, Adams, and Sargin (2016), Deep Neural Networks for YouTube Recommendations](https://research.google.com/pubs/archive/45530.pdf)
- [Ferrari Dacrema, Cremonesi, and Jannach (2019), Are We Really Making Much Progress? A Worrying Analysis of Recent Neural Recommendation Approaches](https://arxiv.org/abs/1907.06902)
