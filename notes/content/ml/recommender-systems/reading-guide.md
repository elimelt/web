---
title: Recommender Systems Reading Guide
category: Recommender Systems
tags:
  - recommender systems
  - retrieval
  - ranking
  - personalization
date: 2026-07-31
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Annotated reading order for the recommender systems notes, from feedback and objectives through retrieval, ranking and counterfactual evaluation, with the YouTube and Facebook paper notes and supporting material.
sources:
  - title: Covington, Adams, and Sargin (2016), Deep Neural Networks for YouTube Recommendations
    url: https://research.google.com/pubs/archive/45530.pdf
    type: paper
  - title: He et al. (2014), Practical Lessons from Predicting Clicks on Ads at Facebook
    url: https://quinonero.net/Publications/predicting-clicks-facebook.pdf
    type: paper
  - title: Cheng et al. (2016), Wide & Deep Learning for Recommender Systems
    url: https://arxiv.org/pdf/1606.07792
    type: paper
  - title: Hu, Koren, and Volinsky (2008), Collaborative Filtering for Implicit Feedback Datasets
    url: https://yifanhu.net/PUB/cf.pdf
    type: paper
  - title: Leskovec, Rajaraman, and Ullman, Mining of Massive Datasets, Chapter 9, Recommendation Systems
    url: https://www.cambridge.org/core/books/mining-of-massive-datasets/recommendation-systems/8E2DDDAEFC644266620945386AB7DFDE
    type: book
---

A recommender system selects and orders items from a catalog for a user on the basis of past behavior and of user and item features. Many production recommenders share a common structure. An objective is defined over the available feedback, a retrieval stage reduces the catalog to a tractable candidate set, a ranking stage orders those candidates with a richer model, and evaluation accounts for the feedback loop between the deployed model and the data it generates. The reading path follows that order.

Each note stands on its own and links to the others, so a reader who arrives with a specific question or from one of the papers can start there instead.

## Reading Path

1. [[ml/recommender-systems/recommender-systems|Recommender Systems]] states the problem: explicit and implicit feedback, popularity and co-occurrence baselines, latent-factor models, the multi-stage pipeline, and the gap between offline metrics and online outcomes.
2. [[ml/recommender-systems/ranking-objectives|Ranking Objectives and Implicit Feedback]] covers how clicks, watches and purchases become training labels, confidence-weighted matrix factorization ([Hu, Koren, and Volinsky, 2008](https://yifanhu.net/PUB/cf.pdf)), and pointwise, pairwise and listwise losses. The loss determines whether a model is trained to produce calibrated probabilities or only a good ordering.
3. [[ml/recommender-systems/retrieval-and-ranking|Retrieval and Ranking]] explains why large systems split into a recall-oriented candidate stage and a precision-oriented ranking stage, how candidates from several sources are blended, and what fails at the boundary.
4. [[ml/recommender-systems/two-tower-retrieval|Two-Tower Retrieval]] describes a common retrieval model: separate user and item encoders scored by a dot product, trained with sampled or in-batch softmax, and served with approximate nearest-neighbor search. Its [[ml/recommender-systems/two-tower-retrieval#Executable Experiment|companion notebook]] trains a small matrix-factorization version on MovieLens 100K.
5. [[ml/recommender-systems/wide-and-deep|Wide and Deep]] is a ranking architecture from [Cheng et al. (2016)](https://arxiv.org/pdf/1606.07792) that trains a linear model over crossed features jointly with a deep embedding model, evaluated on Google Play app recommendations.
6. [[ml/recommender-systems/sequential-recommendation|Sequential and Graph Recommenders]] adds the order of a user's interactions (SASRec, BERT4Rec) and the structure of the user-item graph (PinSage, LightGCN).
7. [[ml/recommender-systems/bias-and-marketplace-effects|Bias, Marketplace Effects, and Counterfactual Evaluation]] treats logs as the output of the deployed policy and covers exploration with contextual bandits, off-policy estimators (IPS, SNIPS, the direct method and doubly robust), and the allocation of exposure among producers in two-sided marketplaces.

## Paper Notes

Each of these notes covers one production paper and assumes notes 1 to 3 of the path.

- [[ml/recommender-systems/deep-neural-networks-for-youtube-recommendations|Deep Neural Networks for YouTube Recommendations]] ([Covington, Adams, and Sargin, 2016](https://research.google.com/pubs/archive/45530.pdf)) describes a complete two-stage system. Candidate generation is trained as extreme multiclass classification with sampled softmax and served by nearest-neighbor search; ranking predicts expected watch time with weighted logistic regression. It pairs with notes 3 and 4.
- [[ml/recommender-systems/predicting-clicks-on-ads-at-facebook|Practical Lessons from Predicting Clicks on Ads at Facebook]] ([He et al., 2014](https://quinonero.net/Publications/predicting-clicks-facebook.pdf)) studies the final stage of an ads ranking cascade: boosted-tree leaves used as features for logistic regression, the effect of data freshness, online learning and calibration. It pairs with notes 2 and 5.

## Supporting Material

[[ml/recommender-systems/intro-mapreduce-spark|Distributed Computing for Data Mining]] covers MapReduce and Spark, which recommender teams use to join logs, count co-occurrences and build training data at scales beyond a single machine.

Chapter 9 of *Mining of Massive Datasets* ([local copy](/ml/recommender-systems/Chapter-9-Recommendation-Systems.pdf)) is a textbook treatment of content-based recommendation, user-based and item-based collaborative filtering, UV decomposition and the Netflix Prize, with exercises. It overlaps with note 1 at a slower pace.

## Sources

- [Covington, Adams, and Sargin (2016), Deep Neural Networks for YouTube Recommendations](https://research.google.com/pubs/archive/45530.pdf)
- [He et al. (2014), Practical Lessons from Predicting Clicks on Ads at Facebook](https://quinonero.net/Publications/predicting-clicks-facebook.pdf)
- [Cheng et al. (2016), Wide & Deep Learning for Recommender Systems](https://arxiv.org/pdf/1606.07792)
- [Hu, Koren, and Volinsky (2008), Collaborative Filtering for Implicit Feedback Datasets](https://yifanhu.net/PUB/cf.pdf)
- [Leskovec, Rajaraman, and Ullman, Mining of Massive Datasets, Chapter 9: Recommendation Systems](https://www.cambridge.org/core/books/mining-of-massive-datasets/recommendation-systems/8E2DDDAEFC644266620945386AB7DFDE)
