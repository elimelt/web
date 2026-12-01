---
title: Practical Lessons from Predicting Clicks on Ads at Facebook
aliases:
  - recc-sys/predicting-clicks-on-ads-at-facebook
category: Recommender Systems
tags:
  - recommender systems
  - machine-learning
  - ads
  - ctr prediction
  - gradient boosted decision trees
  - logistic regression
  - online learning
  - spark
date: 2025-05-17
updated: 2026-12-01
status: evergreen
description: How Facebook's 2014 ads CTR paper combines boosted-tree leaf features with logistic regression, then handles freshness, online learning, and calibration.
authors:
  - elimelt
  - gpt-5.6-sol
  - claude-opus-5-5
sources:
  - title: He et al. (2014), Practical Lessons from Predicting Clicks on Ads at Facebook
    url: https://quinonero.net/Publications/predicting-clicks-facebook.pdf
    type: paper
---

[He et al. (2014)](https://quinonero.net/Publications/predicting-clicks-facebook.pdf) describe the click-through-rate (CTR) prediction model in the final stage of Facebook's ads ranking cascade and measure the modeling and systems factors that determined its accuracy. The central result is a hybrid model in which gradient-boosted decision trees learn non-linear feature combinations, each reached leaf becomes a sparse binary feature, and logistic regression maps those features to a predicted click probability.

The paper also measures the effects of training-data freshness, online updates, feature pruning, and negative downsampling; the [[#Summary of Findings|summary]] lists the results. It is a case study of the production system as of 2014, and Facebook's current ads stack may differ from it.

The paper is a ranking case study relevant to [[ml/recommender-systems/retrieval-and-ranking|retrieval and ranking]], [[ml/recommender-systems/ranking-objectives|ranking objectives]], and [[ml/recommender-systems/recommender-systems|recommender systems]].

## Background

The paper studies the final click prediction stage in Facebook's ads ranking cascade. Unlike sponsored search systems, Facebook did not retrieve ads by query. Ads were targeted by demographics and interests, so the set of ads eligible for a request could be very large. Ranking therefore used a cascade of models of increasing cost, and the paper addresses the last stage, at which the candidate set is small enough to justify a more expensive model.

The problem is to estimate CTR accurately enough for the downstream auction to use the score as a probability. The paper studies prediction quality and calibration and does not optimize revenue directly.

## Metrics

The main metric is normalized entropy, which is normalized log loss. It compares the model's average log loss against the loss of a baseline that always predicts the background CTR.

$$
\text{NE} = \frac{H}{H_{\max}}
$$

with

$$
H = -\frac{1}{n} \sum_{i=1}^{n} \left( \frac{1 + y_i}{2} \log(p_i) + \frac{1 - y_i}{2} \log(1 - p_i) \right)
$$

and

$$
H_{\max} = -(p \log(p) + (1 - p) \log(1 - p))
$$

Here the label $y_i \in \{-1, +1\}$ records whether impression $i$ was clicked, $p_i$ is the predicted click probability, and $p$ is the empirical background CTR. The fractions $(1 \pm y_i)/2$ select one of the two log terms, so $H$ is ordinary log loss. Lower is better. A model that predicts the background CTR for every impression scores NE $= 1$, so NE below 1 measures how much the model improves on that constant. Log loss is easier to drive down when the background CTR is close to 0 or 1, and dividing by $H_{\max}$ removes most of that dependence; at $p = 0.02$, for example, $H_{\max} \approx 0.098$ nats, and a raw log loss of $0.09$ would mean NE $\approx 0.92$.

The paper also tracks **calibration**, defined as

$$
\text{Calibration} = \frac{\text{expected clicks}}{\text{observed clicks}}
$$

so the ideal value is 1. Calibration matters because a model that orders impressions correctly but misstates their probabilities can still produce poor delivery and bidding decisions. For this reason the authors prefer NE to AUC as the main metric.

## Hybrid Model: GBDT Plus Logistic Regression

The hybrid model is built in three steps:

- train boosted decision trees in batch
- use the leaf reached in each tree as a sparse categorical feature
- feed that transformed feature vector into a logistic regression model

Each tree path becomes a learned rule. An example reaches one leaf of each tree, so the input to the linear model is a sparse binary code indicating which rules apply. In the paper's Figure 1 example, the first tree has 3 leaves and the second has 2; an impression that lands in leaf 2 of the first tree and leaf 1 of the second becomes the vector $[0, 1, 0, 1, 0]$. The trees provide supervised non-linear feature crosses, and logistic regression learns a weight for each of those rules.

Table 1 of the paper gives the main result:

| Model | NE relative to trees-only baseline |
| --- | ---: |
| LR + Trees | 96.58% |
| LR only | 99.43% |
| Trees only | 100% |

Since lower NE is better, the hybrid outperforms either model alone. It reduces NE by 3.4% relative to trees alone and by 2.9% relative to plain logistic regression. The paper calls this a significant gain, since most of its feature-engineering experiments reduced NE by only a fraction of a percent.

Boosted trees model non-linearity and feature interactions, while logistic regression keeps the final scorer small, sparse, and inexpensive to evaluate.

## Data Freshness Matters

The authors train on one day and test on the following six days. Accuracy degrades steadily as the gap grows. They report that moving from weekly retraining to daily retraining reduces NE by about 1% for both trees and the hybrid LR-plus-tree model.

A 1% NE gain from freshness indicates that user, ad, and advertiser behavior shift from day to day. The paper concludes that the models are worth retraining at least daily. Training the trees on hundreds of millions of examples is expensive, so the paper trains them daily or every couple of days and updates the inexpensive linear layer online.

## Online Learning for the Linear Layer

The paper compares five SGD learning-rate schemes for online logistic regression:

1. Per-coordinate: the rate below, driven by accumulated squared gradients
2. Per-weight square root: $\alpha / \sqrt{n_{t,i}}$, where $n_{t,i}$ counts the training examples with feature $i$ up to step $t$
3. Per-weight: $\alpha / n_{t,i}$
4. Global: $\alpha / \sqrt{t}$
5. Constant: $\alpha$

The best-performing scheme is the per-coordinate schedule

$$
\eta_{t,i} = \frac{\alpha}{\beta + \sqrt{\sum_{j=1}^{t} \nabla_{j,i}^2}}
$$

with tuned parameters $\alpha = 0.1$ and $\beta = 1.0$.

This scheme achieves the best NE, almost 5% lower than the per-weight $\alpha / n_{t,i}$ schedule, which performs worst. Feature frequencies are highly uneven, and a single global schedule decays the learning rate too quickly for rare features. The per-weight schedule adapts to frequency but decays every rate so fast that training stalls at a suboptimal point. Per-weight square root and constant rates achieve similar, slightly worse NE than per-coordinate.

The paper also compares this best SGD-trained logistic regression to **Bayesian online probit regression** (BOPR). Table 3 gives:

| Model | NE relative to online LR |
| --- | ---: |
| LR | 100% |
| BOPR | 99.82% |

BOPR is therefore marginally better in this offline comparison, by 0.18%. The paper nonetheless favors LR in production because:

- the model stores one weight per active feature instead of a mean and variance pair
- prediction needs one sparse inner product instead of two
- smaller models have better cache locality and lower latency

As a Bayesian model, BOPR gives a predictive distribution in addition to a point estimate, and the paper notes that this can support explore-exploit schemes.

## Online Joiner

Online training of the linear layer requires a real-time stream of labeled examples, which the paper's **online joiner** produces.

The joiner consumes two streams:

- impressions, with the features used at ranking time
- clicks, which arrive later if the user clicks

Negative labels are implicit, since a user takes no action that records the absence of a click. An impression is labeled negative only after a waiting period long enough that a later click is unlikely.

The length of the waiting window determines a tradeoff:

- a longer waiting window improves click coverage
- a shorter window reduces delay and memory pressure

The joiner holds impressions awaiting matching click events in a `HashQueue`, a FIFO buffer combined with a hash map keyed by request ID. After the join window expires, the system emits a positive example, or a negative one if no click arrived.

The paper makes two further practical points:

- missed late clicks bias the real-time stream downward by making CTR look slightly lower than it is
- streaming systems need anomaly protection, because stale or broken click streams can collapse predicted CTR and reduce ad delivery

The authors state that the bias from incomplete click coverage can be kept to decimal points of a percent and corrected for. They also recommend disconnecting the online trainer automatically if the real-time data distribution shifts abruptly.

## Containing Memory and Latency

### Number of Trees

More trees improve NE, but with diminishing returns. The paper reports that almost all of the gain comes from the first 500 trees. The last 1,000 trees reduce NE by less than 0.1% while adding memory, CPU, and latency costs, so the tree count can be cut with little loss of accuracy. One submodel, trained on 4 times less data than the others, starts to overfit after 1,000 trees.

### Feature Importance

The boosting model exposes feature importance via cumulative loss reduction. The distribution is very skewed:

- the top 10 features account for about half of total importance
- the last 300 features contribute less than 1%

Pruning the least important features therefore reduces model size with little loss of accuracy.

## Historical and Contextual Features

The paper splits features into:

- **contextual** features, such as the user's device or the current page
- **historical** features, such as past ad CTR or user CTR

Historical features dominate the top-ranked features. The top 10 by importance are all historical. Among the top 20, only 2 are contextual.

Table 4 compares feature groups:

| Features used | NE relative to contextual-only baseline |
| --- | ---: |
| All | 95.65% |
| Historical only | 96.32% |
| Contextual only | 100% |

Two conclusions follow:

- removing historical features increases NE by about 4.5% relative
- removing contextual features increases NE by under 1%

Contextual features remain necessary for cold start, where the user or ad has little history. The paper also reports that contextual features are more sensitive to freshness, while historical features are more stable over time because they summarize accumulated behavior.

## Coping With Massive Training Data

### Uniform Subsampling

The authors train tree models with subsampling rates in $\{0.001, 0.01, 0.1, 0.5, 1\}$. Accuracy improves with more data, with diminishing returns. The authors report that training on only 10% of the data reduces normalized-entropy performance by about 1% relative to the full dataset, with calibration effectively unchanged. Subsampling is therefore an acceptable tradeoff when training cost is the binding constraint.

### Negative Downsampling

Because clicks are rare, the dataset is heavily imbalanced. The paper downsamples only the negative class and finds that accuracy depends strongly on the sampling rate. The best result comes at a negative downsampling rate of **0.025**.

Downsampling reduces training time and can improve accuracy, but the predictions are miscalibrated unless they are mapped back to the real class prior. The paper gives the correction:

$$
q = \frac{p}{p + (1 - p) / w}
$$

where:

- $p$ is the predicted probability in the downsampled training space
- $w$ is the negative downsampling rate
- $q$ is the recalibrated live-space prediction

Keeping each negative with probability $w$ multiplies the odds of a click by $1/w$, and the correction multiplies them back by $w$: $q/(1-q) = w \cdot p/(1-p)$. At the paper's best rate $w = 0.025$, a prediction of $p = 0.2$ in training space maps to $q = 0.2 / (0.2 + 0.8/0.025) \approx 0.0062$, a live predicted CTR of about 0.6%.

## Summary of Findings

- The largest improvement came from the hybrid architecture, boosted trees that learn sparse rule features followed by logistic regression, and not from the choice of online learner.
- Daily retraining improved NE by about 1% over weekly retraining, which motivated online updates of the inexpensive final layer.
- Per-coordinate learning rates were the best SGD choice for online LR because feature frequencies were highly imbalanced.
- Historical features accounted for most of the predictive power, and contextual features remained necessary for cold start.
- With the model architecture fixed, the remaining engineering work concerned systems details: joining delayed labels, bounding memory, controlling latency, sampling data, and preserving calibration.

## Related Notes

- [[ml/recommender-systems/two-tower-retrieval|Two-Tower Retrieval and the MovieLens 100K experiment]]
- [[ml/recommender-systems/recommender-systems|Recommender Systems]]
- [[ml/recommender-systems/retrieval-and-ranking|Retrieval and Ranking]]
- [[ml/recommender-systems/intro-mapreduce-spark|MapReduce and Spark]]

## Sources

- [He et al. (2014), Practical Lessons from Predicting Clicks on Ads at Facebook](https://quinonero.net/Publications/predicting-clicks-facebook.pdf)
