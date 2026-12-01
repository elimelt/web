---
title: Retrieval and Ranking
category: Recommender Systems
tags:
  - recommender systems
  - retrieval
  - ranking
  - candidate generation
  - collaborative filtering
  - ann
  - two-tower
  - wide and deep
date: 2026-07-31
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Why large recommendation systems split into candidate generation and ranking, what each stage optimizes, and the design errors that commonly appear at the boundary between them.
sources:
  - title: Covington, Adams, and Sargin (2016), Deep Neural Networks for YouTube Recommendations
    url: https://research.google.com/pubs/archive/45530.pdf
    type: paper
  - title: Cheng et al. (2016), Wide & Deep Learning for Recommender Systems
    url: https://arxiv.org/pdf/1606.07792
    type: paper
  - title: Schein, Popescul, Ungar, and Pennock (2002), Methods and Metrics for Cold-Start Recommendations
    url: http://dpennock.com/papers/schein-sigir-2002-cold-start.pdf
    type: paper
  - title: Carbonell and Goldstein (1998), The Use of MMR, Diversity-Based Reranking for Reordering Documents and Producing Summaries
    url: https://www.cs.cmu.edu/~jgc/publication/MMR_DiversityBased_Reranking_SIGIR_1998.pdf
    type: paper
  - title: He et al. (2014), Practical Lessons from Predicting Clicks on Ads at Facebook
    url: https://quinonero.net/Publications/predicting-clicks-facebook.pdf
    type: paper
---

A retrieval-and-ranking pipeline is a cascade of models in which a retrieval stage with low per-item cost selects $k \ll N$ candidates from a catalog of $N$ items, and a ranking stage with higher per-item cost orders them. A re-ranking stage may then apply diversity, business and policy constraints.

Large recommender systems use this structure because scoring the full catalog with the most accurate model would exceed the latency budget of a request. [Covington, Adams, and Sargin](https://research.google.com/pubs/archive/45530.pdf) describe YouTube's version, in which candidate generation reduces millions of videos to hundreds and a ranker orders those into a few dozen recommendations ([[ml/recommender-systems/deep-neural-networks-for-youtube-recommendations|paper note]]).

## Why the Pipeline Splits

Suppose the catalog has $N$ items and the most accurate ranker costs $c_r$ to score one item. Full scoring costs $N c_r$ per request. If a retrieval stage with total cost $C_{\text{ret}}$ first reduces the catalog to $k$ candidates, the request costs

$$
C_{\text{ret}} + k c_r .
$$

With approximate nearest-neighbor (ANN) search over precomputed item vectors, $C_{\text{ret}}$ grows sublinearly in $N$, so the second term usually dominates. [Cheng et al.](https://arxiv.org/pdf/1606.07792) give the scale for Google Play: over a million apps, a serving budget on the order of 10 ms, and retrieval returning on the order of 100 items. With an assumed ranker cost of $c_r = 10\,\mu\text{s}$ per item, scoring $10^6$ apps takes 10 s, while scoring 100 candidates takes 1 ms and fits the budget.

```mermaid
flowchart TD
    C["Full catalog<br/>N items, millions"] -->|"cheap scoring,<br/>optimize recall"| R["Retrieval<br/>candidate generation"]
    R -->|"k ≪ N candidates,<br/>hundreds"| RK["Ranking<br/>rich features, optimize precision"]
    RK -->|"ordered candidates,<br/>dozens"| RR["Re-ranking<br/>diversity, business rules, filters"]
    RR --> S["Final slate"]

    style C fill:#e3f2fd,stroke:#1565c0
    style S fill:#e8f5e9,stroke:#2e7d32
```

## Retrieval Is a Recall Problem

Retrieval requires no calibrated score. Its objective is to avoid discarding items that the ranker would have scored highly.

Common candidate sources include:

- recent popularity
- item-item or user-item collaborative signals
- content similarity
- follow graph or creator graph heuristics
- [[ml/recommender-systems/two-tower-retrieval|two-tower embedding retrieval]] with ANN
- rule-based pools such as new items or inventory-constrained buckets

Production systems often take the union of candidates from several sources, because each source has a different failure mode:

- popularity misses niche intent
- collaborative filtering performs poorly under cold start
- content similarity misses cross-topic transitions
- ANN retrieval inherits the gaps in coverage of its embedding space

## Cold Start and Side-Information Bootstrapping

Most of the retrieval sources above depend on interaction history that a new item or a new user does not yet have. Popularity signals require past exposure, and collaborative signals require past co-occurrence. A new item has neither, and a system that relies only on interaction data never retrieves it.

[Schein, Popescul, Ungar, and Pennock](http://dpennock.com/papers/schein-sigir-2002-cold-start.pdf) address the problem by fitting the collaborative model to content directly. Their aspect model is a latent-class model of co-occurrence, $P(p, a) = \sum_z P(p)\,P(z \mid p)\,P(a \mid z)$, fit over person–actor pairs instead of person–movie pairs: each observed rating of a movie becomes one pair for each actor in its cast. Because movies are absent from the model, a new movie is placed in the latent space by "folding in" its cast, which estimates $P(z \mid m)$ by EM with the fitted parameters held fixed. The mechanism generalizes: any component that learns an embedding space can place a cold item in it by encoding the item's content features.

Two consequences follow for pipeline design:

- retrieval should keep a dedicated content-similarity or metadata-based source, so that new items can enter the candidate set independently of the collaborative sources
- ranking features for a cold item should represent missing history explicitly instead of defaulting to zero or to the population mean, since a mean-imputed quality score for a new item is indistinguishable from the score of an item of average quality

User cold start is the symmetric problem; early sessions rely on registration-time signals (stated interests, device, referral source) until enough interactions accumulate for behavioral retrieval.

## Ranking Is a Precision Problem

Once the candidate set is small, ranking can afford richer features, which often include:

- detailed user history
- contextual features
- item freshness
- quality or trust signals
- business constraints
- calibrated historical statistics

The objective may be click probability, conversion, watch time, revenue, or a weighted combination; [[ml/recommender-systems/ranking-objectives|Ranking Objectives]] compares them. The score must be adequate for the downstream decision rule, which in some systems requires calibrated probabilities and in others only a correct order at the top of the list.

## Model Requirements of Retrieval and Ranking

One architecture rarely suits both stages. Retrieval needs a decomposable score, one of the form $s(u, i) = f(u)^\top g(i)$, so that every item vector $g(i)$ can be computed offline and indexed for ANN search. Only the user vector $f(u)$ is computed per request.

Ranking scores few enough items to drop that constraint, and benefits from:

- cross features between user, item and context
- calibration
- constraint handling
- interpretability for debugging and business logic

Systems therefore often pair a two-tower retriever with a feature-rich ranker such as [[ml/recommender-systems/wide-and-deep|Wide and Deep]].

## Candidate Blending and Source-Budget Allocation

Retrieval commonly returns too many candidates from some sources and too few from others, and candidate blending controls the mix. A common implementation sets per-source quotas on the final $k$ candidates, reserving budget for head items, fresh items, long-tail exploration and supplier obligations: for example at most 40% from popularity, at least 10% for items younger than some age threshold, and a fixed floor for any source tied to a paid placement or a supplier commitment. Without quotas, a step that takes the union and truncates by score keeps whichever source produces the largest raw scores. Scores from different sources are rarely on a common scale, so that source need not be the one the ranker most needs, and the candidate set concentrates in a narrow region of the catalog.

The long-tail exploration budget also keeps the logging probability $\pi_0(a\mid x) > 0$ for items that a purely exploitative retriever would never select, which [[ml/recommender-systems/bias-and-marketplace-effects|counterfactual evaluation]] of a later change favoring those items requires.

## Calibration versus Rank-Order Quality

A ranker can order candidates accurately and still be badly miscalibrated, and the two failures have different symptoms. Rank-order quality (measured by a metric such as NDCG or AUC) concerns only whether higher-relevance items score above lower-relevance ones. Calibration concerns whether the predicted score is correct in absolute terms, for example whether impressions with a predicted 5% click probability are clicked 5% of the time.

[He et al.](https://quinonero.net/Publications/predicting-clicks-facebook.pdf) define calibration for ad click prediction as the ratio of the average predicted CTR to the empirical CTR, with 1.0 indicating perfect calibration, and argue that auction efficiency depends on it ([[ml/recommender-systems/predicting-clicks-on-ads-at-facebook|paper note]]). An ad auction ranks and prices ads by bid times predicted CTR, so a model that underestimates CTR shows fewer impressions than it should. A content quality gate might filter out anything below a fixed predicted-engagement threshold. Both fail if the score is well ordered but systematically inflated or deflated, while NDCG shows no change.

Three consequences follow for pipeline design:

- retrieval needs only rank-order quality, since it discards items and prices nothing
- ranking needs calibration in addition to rank-order quality whenever its output feeds an auction, a budget system, or a hard threshold
- calibration needs periodic refitting (for example an isotonic curve fit on recent held-out data), because base rates drift with seasonality, inventory mix and retraining, while rank order is comparatively stable under those drifts

## Post-Ranking Reranking for Diversity, Policy, and Supply Constraints

After the main score is computed, systems often apply further steps:

- duplicate suppression
- diversity heuristics
- business rules
- supplier exposure constraints
- hard filters for policy or safety

Maximal Marginal Relevance (MMR), from [Carbonell and Goldstein](https://www.cs.cmu.edu/~jgc/publication/MMR_DiversityBased_Reranking_SIGIR_1998.pdf), formalizes diversity reranking. It builds the slate greedily, at each step adding the candidate

$$
\arg\max_{D_i \in R \setminus S} \Bigl[ \lambda \,\mathrm{Sim}_1(D_i, Q) - (1-\lambda) \max_{D_j \in S} \mathrm{Sim}_2(D_i, D_j) \Bigr]
$$

where $R$ is the ranked candidate set, $S$ is what has already been selected, $\mathrm{Sim}_1$ measures relevance to the query or user profile $Q$, and $\mathrm{Sim}_2$ measures similarity between two candidates. At $\lambda = 1$ this reproduces the ranked list. At $\lambda = 0$ it greedily maximizes diversity and ignores relevance. Intermediate values keep most of the ranker's ordering while demoting near-duplicates of items already in the slate.

For example, take three candidates with relevance 0.9, 0.85 and 0.6, where the second is a near-duplicate of the first ($\mathrm{Sim}_2 = 0.95$) and the third is unrelated to both ($\mathrm{Sim}_2 = 0.1$). With $\lambda = 0.7$, the first slot goes to the most relevant item. For the second slot, the near-duplicate scores $0.7 \cdot 0.85 - 0.3 \cdot 0.95 = 0.31$ and the unrelated item scores $0.7 \cdot 0.6 - 0.3 \cdot 0.1 = 0.39$, so the unrelated item is placed second.

A typical pipeline first removes hard-filtered items (policy violations, out-of-stock inventory), then applies exposure floors or caps as constraints on the items eligible for each slot, and then runs diversity reranking over the remainder. Applying the steps in the wrong order, for example diversifying before applying hard filters, can leave the slate less diverse than intended, because the filter removes selected items and their replacements are never compared against the rest of the slate.

## Failure Modes at the Boundary

> [!warning] The boundary hides failures
> A ranker can order only the candidates that retrieval supplies. If recall drops or the candidate mix concentrates on popular items, end-to-end metrics degrade while the dashboards of each stage show no fault.

Typical boundary failures:

- Retrieval recall is low, so relevant items never reach the ranker.
- The retrieval embedding space concentrates around popular items.
- The ranker optimizes a metric that the retriever did not preserve.
- The candidate mix is too homogeneous, so downstream ranking cannot restore diversity.
- Logged training data reflects old retrieval decisions, so both stages reinforce the same bias.

### A Concrete Failure Case

Suppose a two-tower retriever is trained purely on click logs and the ranker is trained on the same logs to predict conversion given a click. A two-week promotion then increases one category's exposure. Clicks on that category rise sharply, and the next retriever refresh, trained on logs that include the promotion period, moves the item and user embeddings for that category closer together, since nothing in the training data distinguishes clicks caused by the promotion from clicks caused by preference.

After the promotion ends, the retriever continues to over-retrieve that category, because the shift in the embeddings persists. The ranker, which competes these items mostly against other candidates the retriever selected, learns from the resulting impressions that the category performs adequately. End-to-end CTR stays flat or rises slightly, because the ranker orders the candidates it receives reasonably well. Category-level recall against a held-out relevance judgment, or a source-coverage metric tracked at the retrieval stage, would have shown the concentration immediately. End-to-end CTR does not, because it is computed only over the items that were retrieved.

## What to Measure

Each stage needs its own metrics, each with an owner and an alert threshold:

| Stage | Metric | What it catches | Blind to |
|---|---|---|---|
| Retrieval | candidate recall against held-out relevant items | items the ranker never gets a chance to see | how well those items get ordered |
| Retrieval | source coverage (share of final slate by candidate source) | one source silently crowding out the others | quality within a source |
| Retrieval | tail coverage (share of slate outside the head-popularity band) | popularity collapse | whether tail items were actually good matches |
| Retrieval | ANN recall@k against exact search, and latency | approximate search degrading below its target operating point | anything about ranking quality |
| Ranking | calibration (predicted vs. empirical rate) | scores that are well-ordered but wrong in an absolute sense | rank-order quality itself |
| Ranking | top-k engagement, watch time, conversion | whether the final ordering serves the actual objective | upstream candidate quality |
| Ranking | business metrics (revenue, supplier exposure balance) | allocation failures invisible to engagement metrics alone | user-side relevance |

A system that measures only end-to-end CTR cannot determine which stage degraded, as in [the failure case above](#a-concrete-failure-case).

## Related Notes

- [[ml/recommender-systems/two-tower-retrieval|Two-Tower Retrieval]], including the MovieLens 100K experiment
- [[ml/recommender-systems/wide-and-deep|Wide and Deep]]
- [[ml/recommender-systems/deep-neural-networks-for-youtube-recommendations|Deep Neural Networks for YouTube Recommendations]]
- [[ml/recommender-systems/predicting-clicks-on-ads-at-facebook|Practical Lessons from Predicting Clicks on Ads at Facebook]]
- [[ml/recommender-systems/bias-and-marketplace-effects|Bias, Marketplace Effects, and Counterfactual Evaluation]]
- [[ml/nlp/reading/information-retrieval|Indexing and Information Retrieval]]

## Sources

- [Covington, Adams, and Sargin (2016), Deep Neural Networks for YouTube Recommendations](https://research.google.com/pubs/archive/45530.pdf)
- [Cheng et al. (2016), Wide & Deep Learning for Recommender Systems](https://arxiv.org/pdf/1606.07792)
- [Schein, Popescul, Ungar, and Pennock (2002), Methods and Metrics for Cold-Start Recommendations](http://dpennock.com/papers/schein-sigir-2002-cold-start.pdf)
- [Carbonell and Goldstein (1998), The Use of MMR, Diversity-Based Reranking for Reordering Documents and Producing Summaries](https://www.cs.cmu.edu/~jgc/publication/MMR_DiversityBased_Reranking_SIGIR_1998.pdf)
- [He et al. (2014), Practical Lessons from Predicting Clicks on Ads at Facebook](https://quinonero.net/Publications/predicting-clicks-facebook.pdf)
