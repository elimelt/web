---
title: Recommender Systems Reading Guide
category: Search and Recommendation
tags:
  - retrieval
  - ranking
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: An index of eleven notes on recommender systems, by topic, with a one-hour reading order, the sections worth reading in the YouTube and Facebook papers, and the code, data and textbook chapter used.
sources:
  - title: Covington, Adams, and Sargin (2016), Deep Neural Networks for YouTube Recommendations
    url: https://research.google.com/pubs/archive/45530.pdf
    type: paper
  - title: He et al. (2014), Practical Lessons from Predicting Clicks on Ads at Facebook
    url: https://quinonero.net/Publications/predicting-clicks-facebook.pdf
    type: paper
  - title: Leskovec, Rajaraman, and Ullman, Mining of Massive Datasets, Chapter 9, Recommendation Systems
    url: https://www.cambridge.org/core/books/mining-of-massive-datasets/recommendation-systems/8E2DDDAEFC644266620945386AB7DFDE
    type: book
---

These eleven notes cover how a recommender system finds, scores and orders items, and how to measure whether it does so well. [Recommender systems](/ml/recommender-systems/recommender-systems) takes about ten minutes to read, and several of the others build on it.

<span id="if-you-have-a-question"></span>

## Candidate retrieval

- [Recommender systems](/ml/recommender-systems/recommender-systems): rating data and its missing entries, matrix factorization, and comparison with tuned counting baselines.
- [Retrieval and ranking](/ml/recommender-systems/retrieval-and-ranking): the stages of a recommender, and how to find the stage that dropped a good item.
- [Two-tower retrieval](/ml/recommender-systems/two-tower-retrieval): separate user and item vectors, in-batch negatives, and the correction for item popularity.
- [Sequential and graph recommenders](/ml/recommender-systems/sequential-recommendation): how much the order of a user's history matters, with SASRec, BERT4Rec and LightGCN.

## Ranking models

- [Ranking objectives](/ml/recommender-systems/ranking-objectives): losses for scores that go to an auction, a page or an index.
- [Gradient boosted trees](/ml/recommender-systems/gradient-boosting): how the trees in click and ranking models are fitted, their default settings, and which features suit them.
- [Wide and deep](/ml/recommender-systems/wide-and-deep): hand-made feature crosses and embeddings, trained jointly.
- [The Facebook paper](/ml/recommender-systems/predicting-clicks-on-ads-at-facebook): click rates that are multiplied by a bid, and the correction needed when non-clicks are left out of training.
- [The YouTube paper](/ml/recommender-systems/deep-neural-networks-for-youtube-recommendations): predicting the next watch, ranking by watch time, and reasons why a good offline score can mislead.

## Evaluation and data preparation

- [Bias and marketplace effects](/ml/recommender-systems/bias-and-marketplace-effects): when the log of an old system can evaluate a new one, and effects on sellers.
- [Counting with MapReduce](/ml/recommender-systems/intro-mapreduce-spark): counting pairs of items over many machines.

<span id="if-you-have-an-hour"></span>

## One-hour reading order

1. [Recommender systems](/ml/recommender-systems/recommender-systems)
2. [Ranking objectives](/ml/recommender-systems/ranking-objectives)
3. [Retrieval and ranking](/ml/recommender-systems/retrieval-and-ranking)
4. [Two-tower retrieval](/ml/recommender-systems/two-tower-retrieval), which is easier after the third
5. [Bias and marketplace effects](/ml/recommender-systems/bias-and-marketplace-effects), which needs none of the others

The third and fourth are enough for candidate retrieval alone. Sequential recommenders, wide and deep, and the notes on the two papers take about ten minutes each.

<span id="the-two-papers-themselves"></span>

## The YouTube and Facebook papers

[YouTube's paper](https://research.google.com/pubs/archive/45530.pdf) describes a whole system and is the better one to read first. It explains how the training examples are chosen (sections 3.3 and 3.4) and how the ranker is trained on watch time (4.2). The layer sizes can be skimmed.

The most useful parts of [Facebook's paper](https://quinonero.net/Publications/predicting-clicks-facebook.pdf) are [[ml/recommender-systems/predicting-clicks-on-ads-at-facebook#Bid times predicted click rate|normalised entropy]] (section 2), trees as features (3.1), and the correction for non-clicks left out of training (6.2 and 6.3). Section 4, on joining clicks to impressions, matters only for building that pipeline.

<span id="code-data-and-a-textbook"></span>

## Code, data and textbook

Each note links its scripts and results. Most use [goodbooks-10k](https://github.com/zygmuntz/goodbooks-10k), six million public book ratings. The smallest model to run is in the [MovieLens notebook](/ml/recommender-systems/movielens-100k-two-tower-retrieval.ipynb), which the two-tower note introduces.

[Chapter 9](/ml/recommender-systems/Chapter-9-Recommendation-Systems.pdf) of *Mining of Massive Datasets* has exercises. Its 35 pages treat recommendation mostly as predicting missing ratings, which the note on recommender systems argues against.
