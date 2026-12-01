---
title: Ranking Objectives and Implicit Feedback
category: Recommender Systems
tags:
  - recommender systems
  - ranking
  - implicit feedback
  - matrix factorization
  - bpr
  - counterfactual evaluation
  - collaborative filtering
  - ads
  - ctr prediction
date: 2026-07-31
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: The construction of training labels from implicit behavioral feedback in recommender systems, confidence-weighted matrix factorization, and pointwise, pairwise and listwise ranking losses chosen to match the quantity the serving layer consumes.
sources:
  - title: Hu, Koren, and Volinsky (2008), Collaborative Filtering for Implicit Feedback Datasets
    url: https://yifanhu.net/PUB/cf.pdf
    type: paper
  - title: Rendle et al. (2009), BPR - Bayesian Personalized Ranking from Implicit Feedback
    url: https://arxiv.org/pdf/1205.2618
    type: paper
  - title: Burges (2010), From RankNet to LambdaRank to LambdaMART
    url: https://www.microsoft.com/en-us/research/wp-content/uploads/2016/02/MSR-TR-2010-82.pdf
    type: paper
  - title: Rendle and Freudenthaler (2014), Improving Pairwise Learning for Item Recommendation from Implicit Feedback
    url: https://doi.org/10.1145/2556195.2556248
    type: paper
---

A ranking objective is the loss function with which a recommender model is trained to order items for a user. In most recommender datasets the labels come from implicit feedback, records of behavior in which users click some items, ignore most, and assign no explicit label to the rest. An observed interaction is then weak evidence of preference, and a missing one is ambiguous.

Ranking losses differ in the unit they score. Pointwise losses score each user-item pair, pairwise losses score a preference between two items, and listwise losses score an entire ranked list.

## Implicit Feedback Is Not Missing Ratings

In explicit-feedback datasets, the label is close to the quantity of interest. A rating of 4 stars for a movie is noisy but is a direct statement of preference.

In implicit-feedback datasets, the log records behavior: clicks, purchases, watches, dwell time and skips. A missing interaction is ambiguous. The user may have disliked the item, never seen it, or seen it at an inopportune moment, or the system may never have exposed it. A zero in the matrix therefore has a different meaning from a one-star rating.

> [!warning] A zero is not a negative label
> Treating every missing interaction as a true negative encodes the previous exposure policy in the model, which then learns to assign low scores to the items the system never showed.

## Confidence-Weighted Matrix Factorization

[Hu, Koren, and Volinsky (2008)](https://yifanhu.net/PUB/cf.pdf) split the implicit signal into a binary preference and a confidence in that preference. The preference is

$$
p_{ui} =
\begin{cases}
1 & r_{ui} > 0 \\
0 & r_{ui} = 0
\end{cases}
$$

and the confidence weight is

$$
c_{ui} = 1 + \alpha r_{ui}
$$

where $r_{ui}$ is the raw amount of interaction (in the paper's TV data, how many times user $u$ fully watched show $i$) and $\alpha$ scales how much repeated behavior raises confidence. The paper reports good results with $\alpha = 40$.

The latent factors are fit by minimizing

$$
\min_{x_*, y_*} \sum_{u,i} c_{ui} (p_{ui} - x_u^\top y_i)^2 + \lambda \left( \sum_u \lVert x_u \rVert^2 + \sum_i \lVert y_i \rVert^2 \right)
$$

With $\alpha = 40$, a show watched 3 times gets $c_{ui} = 121$ and pulls $x_u^\top y_i$ toward 1 with the weight of 121 unwatched shows, each of which pulls its own score toward 0 with weight 1. Unobserved pairs are thus treated as low-confidence non-positives instead of as negatives with the same certainty as a watch. This treatment is consistent with recommendation logs, in which exposure is uneven and the absence of an interaction is weak evidence.

The sum runs over all $mn$ user-item pairs, observed or not. The paper fits it by alternating least squares. Because $c_{ui} = 1$ on every unobserved pair, the $f \times f$ matrix $Y^\top Y$ is computed once per sweep and corrected only on the items each user touched, so a sweep over the $m$ users costs $O(f^2 N + f^3 m)$, where $N$ is the number of nonzero $r_{ui}$.

## Pointwise Objectives

A pointwise objective scores each user-item pair independently. The target may be a click, a purchase, expected watch time or a rating. Logistic regression with cross-entropy loss is a common example:

$$
\mathcal{L}_{\text{point}} = - \sum_{(u,i)} \left[ y_{ui}\log \hat{y}_{ui} + (1-y_{ui})\log(1-\hat{y}_{ui}) \right]
$$

Pointwise training is simple and stable, and it is appropriate when the serving system consumes calibrated probabilities, as the auction in an [[ml/recommender-systems/predicting-clicks-on-ads-at-facebook|ads CTR system]] does.

A pointwise loss optimizes ranking quality only indirectly, because it also penalizes errors in absolute scores that do not change the order. For one user with a clicked item $a$ and unclicked items $b$ and $c$, scores $(0.5, 0.6, 0.05)$ rank $a$ second with a cross-entropy of 1.66. Scores $(0.6, 0.55, 0.55)$ rank $a$ first but cost 2.11, mostly because $c$ is scored far above 0, which does not affect the order.

## Pairwise Objectives

Pairwise losses train on preferences of the form "user $u$ preferred item $i$ over item $j$." Such preferences correspond more directly to the ranking problem.

[Bayesian Personalized Ranking (BPR)](https://arxiv.org/pdf/1205.2618) defines a training set of triples $(u,i,j)$ where $i$ is an item $u$ interacted with and $j$ is any item $u$ did not interact with. The optimization target is

$$
\max_\Theta \sum_{(u,i,j)} \log \sigma(\hat{x}_{uij}) - \lambda_\Theta \lVert \Theta \rVert^2
$$

where $\hat{x}_{uij} = \hat{x}_{ui} - \hat{x}_{uj}$ and $\sigma$ is the logistic function. The objective is a smoothed per-user AUC: AUC counts the fraction of pairs with $\hat{x}_{uij} > 0$ through a step function, and BPR replaces the step with the differentiable $\log \sigma$. It trains on the ordering directly instead of treating missing entries as fixed labels.

Pairwise training requires a choice of the negatives $j$ against which positives are compared. The paper samples triples uniformly with replacement. The gradient of $\log \sigma(\hat{x}_{uij})$ is $\sigma(-\hat{x}_{uij})$ times the gradient of $\hat{x}_{uij}$, so a negative already scored 3 below the positive contributes a factor of only 0.047. When item popularity is long-tailed, most uniform draws are such easy negatives, and [Rendle and Freudenthaler (2014)](https://doi.org/10.1145/2556195.2556248) show that SGD convergence slows considerably; their sampler oversamples high-scoring negatives. A highly scored unobserved item is also more likely to be one the user would have liked but never saw, so aggressive hard-negative mining can train against true positives.

## Listwise Objectives

Listwise methods tie the loss to the whole ranked list. They are typically motivated by list metrics such as NDCG, MAP, or watch-time-weighted slate utility, which change only when two items swap positions and are therefore flat or discontinuous in the model scores.

[Burges (2010)](https://www.microsoft.com/en-us/research/wp-content/uploads/2016/02/MSR-TR-2010-82.pdf) traces one line of methods that works around this:

- **RankNet** turns pairwise ordering into a differentiable probabilistic loss. It is itself a pairwise method.
- **LambdaRank** specifies the gradient directly instead of a loss. For a pair in which item $i$ is more relevant than item $j$, the gradient on the score $s_i$ is the RankNet gradient scaled by $|\Delta \text{NDCG}_{ij}|$, the change in NDCG from swapping $i$ and $j$ in the current sorted list, so pairs whose swap would move the metric more receive larger updates.
- **LambdaMART** uses those lambda gradients as the targets of gradient-boosted regression trees (MART).

An ensemble of LambdaMART rankers won Track 1 of the 2010 Yahoo! Learning to Rank Challenge, and the method remains in wide use for reranking on heterogeneous tabular features.

## Which Objective Matches Which Problem

The appropriate choice depends on what the serving layer consumes.

| Situation | Usually a good starting point | Why |
| --- | --- | --- |
| Ads CTR prediction | Pointwise | The auction and pacing logic consume calibrated probabilities. |
| Candidate retrieval | Pairwise or sampled-softmax classification | Relative order matters more than exact calibration. |
| Search or recommendation reranking | Pairwise or listwise | Metric depends on top-of-list order. |
| Mixed business constraints | Pointwise score plus reranking, or multi-objective ranking | One loss rarely captures the whole slate objective. |

Sampled softmax treats retrieval as classification over the catalog, normalizing over the positive and a sample of negatives, as in [[ml/recommender-systems/two-tower-retrieval|two-tower retrieval]] and the [[ml/recommender-systems/deep-neural-networks-for-youtube-recommendations|YouTube candidate generator]].

> [!tip] Match the loss to what the serving layer consumes
> If downstream logic reads the score as a probability, as ad auctions and pacing do, train pointwise and calibrate. If downstream logic uses only the order, pairwise or listwise losses concentrate model capacity on the comparisons that affect the metric.

## Common Errors

- Treating every missing interaction as a true negative.
- Optimizing a pointwise loss when the product metric is top-k ranking quality.
- Sampling negatives that are too easy, so most gradient steps carry almost no signal.
- Forgetting that the logged negatives depend on past exposure policy.

The last of these is treated in [[ml/recommender-systems/bias-and-marketplace-effects|bias, marketplace effects, and counterfactual evaluation]]. Logged data depends on the logging policy, and the choice of objective function alone does not correct for that dependence.

## Related Notes

- [[ml/recommender-systems/recommender-systems|Recommender Systems]]
- [[ml/recommender-systems/retrieval-and-ranking|Retrieval and Ranking]]
- [[ml/recommender-systems/bias-and-marketplace-effects|Bias, Marketplace Effects, and Counterfactual Evaluation]]
- [[ml/recommender-systems/two-tower-retrieval|Two-Tower Retrieval and the MovieLens 100K experiment]]

## Sources

- [Hu, Koren, and Volinsky (2008), Collaborative Filtering for Implicit Feedback Datasets](https://yifanhu.net/PUB/cf.pdf)
- [Rendle et al. (2009), BPR: Bayesian Personalized Ranking from Implicit Feedback](https://arxiv.org/pdf/1205.2618)
- [Burges (2010), From RankNet to LambdaRank to LambdaMART](https://www.microsoft.com/en-us/research/wp-content/uploads/2016/02/MSR-TR-2010-82.pdf)
- [Rendle and Freudenthaler (2014), Improving Pairwise Learning for Item Recommendation from Implicit Feedback](https://doi.org/10.1145/2556195.2556248)
