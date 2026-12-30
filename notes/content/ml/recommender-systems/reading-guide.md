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
description: Ten notes on recommender systems, listed by the question that brings you here. Which one to read first, what an hour covers, what to read in the YouTube and Facebook papers, and where the code and data are.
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

If the subject is new to you, start with [Recommender systems](/ml/recommender-systems/recommender-systems). It takes about ten minutes, and several of the others build on it. Otherwise, find your question.

## If you have a question

| You're asking | Read |
| --- | --- |
| Is my model any better than counting? | [Recommender systems](/ml/recommender-systems/recommender-systems). Often barely, if the counting is tuned with the same care. |
| Good items never reach the page. Who drops them? | [Retrieval and ranking](/ml/recommender-systems/retrieval-and-ranking). Exactly one stage did, and five lines of code name it. |
| Why did the bestsellers vanish after I trained on in-batch negatives? | [Two-tower retrieval](/ml/recommender-systems/two-tower-retrieval). Training took popularity out of the score. One number per item puts it back. |
| Which loss should I train with? | [Ranking objectives](/ml/recommender-systems/ranking-objectives). That depends on whether the scores go to an auction, a page or an index. |
| Does the order of someone's history matter? | [Sequential and graph recommenders](/ml/recommender-systems/sequential-recommendation). Shuffle the histories and see whether the hits fall. |
| Do I still have to build feature crosses by hand? | [Wide and deep](/ml/recommender-systems/wide-and-deep). For a few pairs that break the pattern, yes. |
| It looks good offline. Why does nothing change live? | [The YouTube paper](/ml/recommender-systems/deep-neural-networks-for-youtube-recommendations), for five ways a good score can mislead. |
| Can my old log say whether the new model is better? | [Bias and marketplace effects](/ml/recommender-systems/bias-and-marketplace-effects). Only if the old system sometimes picked at random. |
| My scores get multiplied by a bid. Is the right order enough? | [The Facebook paper](/ml/recommender-systems/predicting-clicks-on-ads-at-facebook). No. Leave non-clicks out of training without correcting for it, and the wrong ad can win. |
| How do I count pairs of items over many machines? | [Counting with MapReduce](/ml/recommender-systems/intro-mapreduce-spark). This one is about preparing the data, not about models. |

## If you have an hour

1. [Recommender systems](/ml/recommender-systems/recommender-systems)
2. [Ranking objectives](/ml/recommender-systems/ranking-objectives)
3. [Retrieval and ranking](/ml/recommender-systems/retrieval-and-ranking)
4. [Two-tower retrieval](/ml/recommender-systems/two-tower-retrieval), which is easier after the third
5. [Bias and marketplace effects](/ml/recommender-systems/bias-and-marketplace-effects), which needs none of the others

For candidate generation alone, read the third and fourth. With more time, go on to sequential recommenders, wide and deep, and the notes on the two papers, at about ten minutes each.

## The two papers themselves

Read [YouTube's](https://research.google.com/pubs/archive/45530.pdf) first, because it describes a whole system. Look for how the training examples are chosen (sections 3.3 and 3.4) and how the ranker learns watch time (4.2), and skim the layer sizes.

In [Facebook's](https://quinonero.net/Publications/predicting-clicks-facebook.pdf), read about normalised entropy (section 2), trees as features (3.1), and correcting for the non-clicks left out (6.2 and 6.3). Skip section 4, on joining clicks to impressions, unless you have to build that.

## Code, data and a textbook

Each note links its scripts and results. Most use [goodbooks-10k](https://github.com/zygmuntz/goodbooks-10k), six million public book ratings. The smallest model to run is in the [MovieLens notebook](/ml/recommender-systems/movielens-100k-two-tower-retrieval.ipynb), and the two-tower note ends with a change to try in it.

For exercises, take [chapter 9](/ml/recommender-systems/Chapter-9-Recommendation-Systems.pdf) of *Mining of Massive Datasets*. Its 35 pages treat recommendation mostly as predicting missing ratings, which the first note argues against.
