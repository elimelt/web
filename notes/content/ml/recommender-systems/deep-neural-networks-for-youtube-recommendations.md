---
title: Deep Neural Networks for YouTube Recommendations
category: Recommender Systems
tags:
  - recommender systems
  - youtube
  - retrieval
  - ranking
  - deep learning
  - candidate generation
  - ann
date: 2026-07-31
updated: 2026-12-01
status: evergreen
description: How the 2016 YouTube recommender paper uses sampled-softmax candidate generation, approximate nearest-neighbor retrieval, and watch-time ranking.
authors:
  - elimelt
  - gpt-5.6-sol
  - claude-opus-5-5
sources:
  - title: Covington, Adams, and Sargin (2016), Deep Neural Networks for YouTube Recommendations
    url: https://research.google.com/pubs/archive/45530.pdf
    type: paper
---

[Covington, Adams, and Sargin (2016)](https://research.google.com/pubs/archive/45530.pdf) describe the two-stage deep neural network system that YouTube used to generate homepage recommendations. Candidate generation reduces millions of videos to hundreds through a sampled-softmax model served with approximate nearest-neighbor search. A separate neural ranker then orders those candidates using hundreds of features and a watch-time-weighted objective.

The paper is a case study of the production system as of 2016, and YouTube's current architecture may differ from it.

| Stage | Input scale | Model and objective | Serving output |
| --- | ---: | --- | --- |
| Candidate generation | Millions of videos | Feed-forward network trained to predict the next watch with sampled softmax | Hundreds of candidates retrieved by approximate nearest-neighbor search |
| Ranking | Hundreds of candidates | Feed-forward network with rich user-video features and watch-time-weighted logistic loss | A few dozen ordered recommendations |

## The Setup

YouTube's corpus contains millions of videos, and recommendations must be produced within a tight latency budget. The paper frames recommendation as two distinct problems:

1. **Candidate generation** reduces the corpus from millions of videos to a few hundred.
2. **Ranking** scores those candidates with a richer feature set and orders them for display.

Scoring the full catalog with the most accurate model would exceed the latency budget, so a model of lower computational cost selects the candidates to which the more expensive model is applied. The split also lets the ranker blend in candidates from other sources, which the paper's system diagram shows. [[ml/recommender-systems/retrieval-and-ranking|Retrieval and Ranking]] covers the same division in general.

```mermaid
flowchart TD
    C["Video corpus<br/>millions of videos"] -->|"sampled softmax training,<br/>ANN serving"| CG["Candidate generation<br/>coarse personalization"]
    OS["Other candidate sources"] --> RK
    CG -->|"hundreds of candidates"| RK["Ranking<br/>hundreds of features,<br/>watch-time-weighted logistic regression"]
    RK -->|"dozens shown"| UI["Homepage recommendations"]

    style C fill:#e3f2fd,stroke:#1565c0
    style UI fill:#e8f5e9,stroke:#2e7d32
```

> [!quote] Why ranking gets richer features
> "During ranking, we have access to many more features describing the video and the user's relationship to the video because only a few hundred videos are being scored rather than the millions scored in candidate generation."
> — [Covington, Adams, and Sargin (2016)](https://research.google.com/pubs/archive/45530.pdf), section 4

## Candidate Generation

Candidate generation is posed as extreme multiclass classification. Given a user $U$ and context $C$, the model predicts which video $i$ from the corpus $V$ will be watched at time $t$:

$$
P(w_t = i \mid U, C) = \frac{e^{v_i \cdot u}}{\sum_{j \in V} e^{v_j \cdot u}}
$$

where $u$ is an embedding of the user and context produced by the network, and $v_j$ is a learned output embedding for video $j$.

Training normalizes over the positive and several thousand sampled negatives instead of the full catalog, and corrects for the sampling with importance weighting. The authors report a speedup of more than 100 times over a full softmax; hierarchical softmax did not reach comparable accuracy. At serving time calibrated probabilities are not needed, only the ranking of $v_j \cdot u$, so the scoring problem reduces to nearest-neighbor search in dot-product space. The paper reports that A/B results were not particularly sensitive to which approximate search algorithm was used. The model is therefore trained as a classifier and deployed as an embedding retriever, the same arrangement as [[ml/recommender-systems/two-tower-retrieval|two-tower retrieval]].

### Candidate Model Architecture

The user embedding $u$ comes from a feed-forward network over these inputs:

- watch history as a variable-length bag of video IDs, each embedded and then averaged; averaging performed better than sum or component-wise max
- search history as a bag of query unigrams and bigrams, embedded and averaged the same way
- geographic region and device, embedded and concatenated
- gender, logged-in state and age as real values normalized to $[0,1]$
- example age, described [[#Freshness and Example Age|below]]

The paper's main experiment uses a vocabulary of **1M videos** and **1M search tokens**, **256-dimensional** embeddings, and at most **50 recent watches** and **50 recent searches** per user. The hidden layers form a tower that narrows with depth and ends at the 256-dimensional softmax space:

- depth 0: a linear layer from the concatenated inputs to 256 dimensions
- depth 1: `256 ReLU`
- depth 2: `512 ReLU -> 256 ReLU`
- depth 3: `1024 ReLU -> 512 ReLU -> 256 ReLU`
- depth 4: `2048 ReLU -> 1024 ReLU -> 512 ReLU -> 256 ReLU`

Averaging makes the input an unordered bag, so the model receives no information about the order of a user's watches or searches. For search tokens the authors discard order deliberately, as described in the next section. [[ml/recommender-systems/sequential-recommendation|Sequential recommendation]] models the order that this design leaves out.

## Choosing the Surrogate Task

Homepage recommendation has no natural labels, since the only observations are what users watched after seeing a page that an earlier policy generated. The authors therefore train on a surrogate task, predicting a future watch, and make several choices about how examples are built.

- **All watches.** Examples come from every YouTube watch, including videos embedded on other sites, not only watches of recommended videos. Training only on the recommender's own output would bias it toward exploitation and make it hard for new content to surface.
- **Equal weight per user.** Each user contributes a fixed number of examples, so a small set of highly active users does not dominate the loss.
- **Predict the next watch.** Video consumption is asymmetric: episodes of a series are watched in order, and users often move from popular videos in a genre to niche ones. The model is given only actions before the label watch and predicts that watch. This outperformed the common practice of holding out a random watch and predicting it from history on both sides, which leaks future information.
- **Withhold information.** If a user has just searched for a query, a classifier given the latest search can predict the next watch by reproducing that search results page. This improves the surrogate metric, but the authors found that reproducing the last search page as homepage recommendations performs very poorly. Representing searches as an unordered bag of tokens hides which query produced the label.

The target that is easiest to fit offline is therefore not necessarily the one that transfers to online performance.

## Freshness and Example Age

Training examples span a window of several weeks, and the popularity of a newly uploaded video changes sharply during that window. A model trained without a time feature predicts approximately the average likelihood of each video over the training window, which underestimates recent uploads.

The paper adds the age of each training example as a feature:

$$
\text{example age} = t_{\max} - t_N
$$

where $t_{\max}$ is the latest time observed in the training data and $t_N$ is the time of the example. At serving time the feature is set to zero, or slightly negative, so the model scores videos as of the end of the training window. For one example video, the paper shows that the model with this feature reproduces the spike in popularity after upload that the data contain.

## Ranking for Watch Time

The ranker scores each candidate impression separately with a richer feature set. The paper reports **hundreds of features**, split roughly evenly between categorical and continuous. Examples include the impression video ID, the IDs of recently watched videos, the time since the user last watched a video on the same topic, and how many times the video has already been shown to the user, which lets the model demote videos the user has repeatedly passed over.

### Ranking Model Architecture

The ranker follows the same design as the candidate generator.

- Categorical features are **univalent**, such as the impression video ID, or **multivalent**, such as the bag of recently watched video IDs; multivalent features are averaged.
- Each ID space has its own embedding table, with dimension growing roughly with the **logarithm of vocabulary size**. Very large ID spaces are truncated to the top $N$ values by frequency in clicked impressions, and out-of-vocabulary values map to the zero embedding.
- Features in the same ID space **share embeddings**. A single video-ID table serves the impression video, the last watched video and the video that seeded the recommendation, but each feature enters the network separately so the upper layers can learn a different use for each.

Each continuous feature $x$ is normalized to $\tilde{x} \in [0,1)$ by its empirical cumulative distribution, approximated by interpolating between quantiles of its values, so that $\tilde{x}$ is roughly uniform. The network also receives $\tilde{x}^2$ and $\sqrt{\tilde{x}}$; removing those powers from the best model increases the loss by **0.2%**. The best hidden-layer configuration in the paper's Table 1 is `1024 ReLU -> 512 ReLU -> 256 ReLU`.

### Weighted Logistic Regression

The ranker predicts expected watch time per impression instead of click probability. It is trained with logistic loss in which clicked impressions are weighted by their watch time $T_i$ and unclicked impressions receive unit weight. With $N$ impressions of which $k$ are clicked, the odds that the model learns are

$$
\frac{\sum_i T_i}{N - k} = \frac{E[T]}{1 - P} \approx E[T](1 + P),
$$

where $E[T] = \sum_i T_i / N$ is the expected watch time per impression and $P = k/N$ is the click-through rate. Because $P$ is small, the odds are close to $E[T]$. At serving time the output layer uses $e^{Wx + b}$, the odds, as the score.

For example, take 1,000 impressions with 50 clicks and 200 seconds of watch time per click. Then $E[T] = 10{,}000 / 1{,}000 = 10$ s and the learned odds are $10{,}000 / 950 \approx 10.5$ s, which is $E[T]$ multiplied by $1/(1-P) \approx 1.05$ for this example. A video with the same click-through rate but 20 seconds of watch time per click would score one tenth as high, while a click-probability model would score the two equally.

> [!quote] The paper's argument against CTR
> "Ranking by click-through rate often promotes deceptive videos that the user does not complete ("clickbait") whereas watch time better captures engagement."
> — [Covington, Adams, and Sargin (2016)](https://research.google.com/pubs/archive/45530.pdf), section 4

## Experimental Results

Ranking models are compared by **weighted, per-user loss** on next-day holdout data. For each user, every pair of a clicked and an unclicked impression from the same page is scored; when the unclicked one scores higher, the clicked impression's watch time counts as mispredicted. The metric is mispredicted watch time as a fraction of total watch time.

The model with no hidden layers has a loss of **41.6%**, and the best configuration, `1024 -> 512 -> 256`, reaches **34.6%**. Training with positive and negative examples weighted equally increases the loss by **4.1%**.

In candidate generation, the depth-0 model behaves as a linear factorization and performs very similarly to YouTube's predecessor matrix-factorization system. Adding search history, example age and the other features raises holdout mean average precision (MAP), and deeper towers raise it further. The authors attribute the gain from depth to the network modeling interactions between the added features.

## Design Lessons

- Retrieval and ranking have different cost constraints, so they use different models and features.
- The choice of training label and the information withheld from the model affect online quality as much as the architecture.
- Freshness is modeled with an explicit time feature when popularity changes within the training window.
- When clicks are a poor proxy for value, weighting the ranker's loss by a value signal such as watch time changes what it learns to promote.

## Related Notes

- [[ml/recommender-systems/retrieval-and-ranking|Retrieval and Ranking]]
- [[ml/recommender-systems/two-tower-retrieval|Two-Tower Retrieval]]
- [[ml/recommender-systems/sequential-recommendation|Sequential Recommendation]]
- [[ml/recommender-systems/ranking-objectives|Ranking Objectives]]
- [[ml/recommender-systems/wide-and-deep|Wide and Deep]]
- [[ml/recommender-systems/predicting-clicks-on-ads-at-facebook|Practical Lessons from Predicting Clicks on Ads at Facebook]]

## Sources

- [Covington, Adams, and Sargin (2016), Deep Neural Networks for YouTube Recommendations](https://research.google.com/pubs/archive/45530.pdf)
