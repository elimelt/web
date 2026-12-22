---
title: Wide and Deep
category: Recommender Systems
tags:
  - recommender systems
  - ranking
  - wide and deep
  - embeddings
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Wide & Deep jointly trains a linear model over crossed features and a deep embedding model, so that one ranker memorizes rare feature combinations and generalizes to unseen ones. On Google Play it raised the app acquisition rate by 3.9% over a wide-only model.
sources:
  - title: Cheng et al. (2016), Wide & Deep Learning for Recommender Systems
    url: https://arxiv.org/abs/1606.07792
    type: paper
  - title: Guo et al. (2017), DeepFM, A Factorization-Machine based Neural Network for CTR Prediction
    url: https://arxiv.org/abs/1703.04247
    type: paper
  - title: Wang et al. (2017), Deep & Cross Network for Ad Click Predictions
    url: https://arxiv.org/abs/1708.05123
    type: paper
---

The binary feature `AND(user_installed_app=netflix, impression_app=pandora)` is 1 when a user who has installed Netflix is shown Pandora in the Google Play store. A linear model can give that one conjunction a weight of its own. It has no weight for a conjunction that never occurred in training, while a model built on embeddings can score any pair.

Wide & Deep ([Cheng et al., 2016](https://arxiv.org/abs/1606.07792)) trains both kinds of model together as one ranker. A linear model over sparse raw and crossed features forms the wide component, and a feed-forward network over feature embeddings forms the deep component. Their outputs are summed before a single sigmoid.

## Memorization and Generalization

In the paper's loose definitions, **memorization** is learning frequent co-occurrences of items or features from historical data. **Generalization** uses the transitivity of correlation to score combinations that rarely or never occurred. A model trained on sparse interaction logs needs both, since some rare feature crosses are valuable and many feature combinations never appear in training.

The wide component memorizes through cross-product transformations. A cross-product transformation of binary features is 1 if and only if all its constituent features are 1. If the Netflix-Pandora conjunction has historically predicted installs, the linear model can weight exactly that conjunction. It captures only the crosses the feature engineer specified, and it cannot score a query-item pair absent from training, because that cross has no learned weight.

Generalization comes from the deep component's embeddings. A user who has installed many video apps but never this music app may still lie near it in embedding space.

When the query-item matrix is sparse and high-rank, most pairs should have no interaction, yet dense embeddings give every pair a nonzero prediction. A deep-only model over-generalizes and recommends less relevant items, particularly to users with niche preferences.

## Architecture

The model predicts the probability of a positive label (in the paper, an app install) as

$$
P(Y = 1 \mid x) = \sigma\left(w_{\text{wide}}^\top [x, \phi(x)] + w_{\text{deep}}^\top a^{(l_f)} + b\right)
$$

where:

- $x$ is the vector of raw features and $\phi(x)$ the cross-product transformations of them
- $a^{(l_f)}$ is the activation of the last hidden layer of the deep component
- $w_{\text{wide}}$, $w_{\text{deep}}$ and the bias $b$ are learned together

A cross enters the logit additively, and only where it equals 1. With illustrative numbers, suppose the deep term is $-0.5$ and the bias $-1.0$. With no active cross the install probability is $\sigma(-1.5) \approx 0.18$. If the Netflix-Pandora cross is active with weight $2.0$, it rises to $\sigma(0.5) \approx 0.62$, and a weight of $-2.0$ lowers it to $\sigma(-3.5) \approx 0.03$. Either weight changes the score of that one conjunction only, whereas moving an embedding changes the score of every pair that uses it.

```mermaid
flowchart TD
    subgraph W["Wide (memorize)"]
        SF["Sparse features<br/>+ cross-product transforms"] --> LM["Linear model"]
    end

    subgraph D["Deep (generalize)"]
        CF["Categorical features"] --> EMB["Embeddings"]
        EMB --> CAT["Concatenate with<br/>continuous features"]
        CAT --> MLP["ReLU hidden layers"]
    end

    LM --> OUT["Joint output<br/>sigmoid over the sum"]
    MLP --> OUT
    OUT --> Y["P(app acquisition)"]

    style W fill:#e3f2fd,stroke:#1565c0
    style D fill:#e8f5e9,stroke:#2e7d32
```

Joint training differs from an ensemble, whose members are trained separately and must each be accurate alone. In Wide & Deep the loss is backpropagated through both components at once. The wide component then only has to correct the errors of the deep component, and it needs few crosses. The paper trains the wide part with FTRL and L1 regularization, which sets many cross weights exactly to zero, and the deep part with AdaGrad.

> [!note]- Google Play model configuration
> The wide component is the cross-product of the apps a user has installed and the impression app. The deep component learns a 32-dimensional embedding for each categorical feature and concatenates the embeddings with continuous features, which are normalized to $[0, 1]$ through their empirical CDF, into a vector of about 1200 dimensions that feeds 3 ReLU layers. Training used over 500 billion examples. Each new model is warm-started from the embeddings and linear weights of the previous one, so a retrain does not start from scratch.

## Results on Google Play

Google Play had over 1 billion active users and over 1 million apps. In a live experiment, Wide & Deep raised the app acquisition rate on the store's main page by **3.9%** relative to the control, a wide-only logistic regression. A deep-only model with the same features and network gained 2.9%. Wide & Deep added about **1%** over it, and both gains were statistically significant.

Offline AUC barely separated the models: 0.726 wide-only, 0.722 deep-only, 0.728 Wide & Deep. The authors suggest the online effect is larger because the live system can show exploratory recommendations and learn from the responses, while offline impressions and labels are fixed.

At peak traffic the servers score over 10 million apps per second. Scoring a request's candidates in one batch on one thread took 31 ms. Smaller batches on several threads cut client-side latency to 14 ms, serving overhead included.

## Place in a Recommender Pipeline

In the paper's pipeline, retrieval reduces the catalog to on the order of 100 candidates, and Wide & Deep scores each with $P(y \mid x)$. At that stage the model can use impression-time features and arbitrary user-item crosses. It does not need the separate user and item towers that approximate nearest-neighbor retrieval requires ([[ml/recommender-systems/two-tower-retrieval|Two-Tower Retrieval]]), and its higher cost per candidate is incurred for about 100 candidates instead of the whole catalog.

## Later Architectures

The wide component's crosses are chosen by hand. Later models keep explicit feature interactions beside a deep network but learn them, without manual feature engineering. DeepFM ([Guo et al., 2017](https://arxiv.org/abs/1703.04247)) replaces the wide component with a factorization machine that shares the deep embeddings. The Deep & Cross Network ([Wang et al., 2017](https://arxiv.org/abs/1708.05123)) replaces it with a cross network that learns bounded-degree crosses.

## Related Notes

- [[ml/recommender-systems/retrieval-and-ranking|Retrieval and Ranking]]
- [[ml/recommender-systems/two-tower-retrieval|Two-Tower Retrieval]]
- [[ml/recommender-systems/deep-neural-networks-for-youtube-recommendations|Deep Neural Networks for YouTube Recommendations]]
- [[ml/recommender-systems/predicting-clicks-on-ads-at-facebook|Practical Lessons from Predicting Clicks on Ads at Facebook]]

## Sources

- [Cheng et al. (2016), Wide & Deep Learning for Recommender Systems](https://arxiv.org/abs/1606.07792)
- [Guo et al. (2017), DeepFM: A Factorization-Machine based Neural Network for CTR Prediction](https://arxiv.org/abs/1703.04247)
- [Wang et al. (2017), Deep & Cross Network for Ad Click Predictions](https://arxiv.org/abs/1708.05123)
