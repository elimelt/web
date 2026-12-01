---
title: Bias, Marketplace Effects, and Counterfactual Evaluation
category: Recommender Systems
tags:
  - recommender systems
  - selection bias
  - exposure bias
  - contextual bandits
  - counterfactual evaluation
  - fairness
  - ads
date: 2026-07-31
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: The dependence of recommender logs on the logging policy, exploration with contextual bandits, offline policy evaluation with IPS, SNIPS, the direct method and doubly robust estimators, and the allocation of producer-side exposure in two-sided marketplaces alongside user relevance.
sources:
  - title: Li et al. (2010), A Contextual-Bandit Approach to Personalized News Article Recommendation
    url: https://arxiv.org/pdf/1003.0146
    type: paper
  - title: Li et al. (2014), Counterfactual Estimation and Optimization of Click Metrics for Search Engines
    url: https://arxiv.org/pdf/1403.1891
    type: paper
  - title: Chaney, Stewart, and Engelhardt (2018), How Algorithmic Confounding in Recommendation Systems Increases Homogeneity and Decreases Utility
    url: https://arxiv.org/pdf/1710.11214
    type: paper
  - title: Patro et al. (2020), FairRec
    url: https://arxiv.org/pdf/2002.10764
    type: paper
  - title: Dudík, Langford, and Li (2011), Doubly Robust Policy Evaluation and Learning
    url: https://arxiv.org/pdf/1103.4601
    type: paper
  - title: Swaminathan and Joachims (2015), The Self-Normalized Estimator for Counterfactual Learning
    url: https://proceedings.neurips.cc/paper_files/paper/2015/hash/39027dfad5138c9ca0c474d71db915c3-Abstract.html
    type: paper
  - title: Chapelle, Joachims, Radlinski, and Yue (2012), Large-Scale Validation and Analysis of Interleaved Search Evaluation
    url: https://www.cs.cornell.edu/people/tj/publications/chapelle_etal_12a.pdf
    type: paper
  - title: Kuang et al. (2018), Stable Prediction across Unknown Environments
    url: https://arxiv.org/pdf/1806.06270
    type: paper
  - title: Zou et al. (2019), Reinforcement Learning to Optimize Long-term User Engagement in Recommender Systems
    url: https://arxiv.org/pdf/1902.05570
    type: paper
  - title: Chen et al. (2020), Bias and Debias in Recommender System, A Survey and Future Directions
    url: https://arxiv.org/pdf/2010.03240
    type: paper
---

Recommendation logs are generated under the recommender's own policy. The policy determines which items each user is shown, only shown items can receive feedback, and the labels used for the next training run therefore depend on the current policy's decisions. Recommendation data is in this sense the product of an intervention by the system and not a passive observation of user preference.

The consequences include selection bias in the training data, the need for exploration and for offline policy evaluation with known propensities, and, in two-sided marketplaces, the question of how exposure is allocated among producers.

## Logged Data Is Policy-Shaped

If a platform shows only head items, its logs contain many interactions with head items and little evidence about the tail. The scarcity of tail interactions then reflects how rarely the policy exposed tail items and gives little information about their quality.

This creates a feedback loop:

1. policy chooses exposure
2. exposure determines which labels can be observed
3. observed labels train the next policy

Chaney, Stewart, and Engelhardt simulate this loop and find that training on recommendation data confounded in this way homogenizes user behavior without increasing utility.

## Biases That Matter in Practice

The survey by Chen et al. separates the following biases, among others:

- **Selection bias**: users choose which items to rate or interact with, so the observed feedback is not a representative sample of all user-item preferences.
- **Exposure bias**: users see only a subset of items, so an unobserved interaction does not imply negative preference.
- **Position bias**: users interact more with items in higher positions, independently of relevance.
- **Popularity bias**: popular items are recommended more often than their popularity warrants, which further increases their observed engagement.

These biases interact. Popular items receive higher positions, higher positions generate more clicks, and those clicks train the next model.

## Exploration and Contextual Bandits

The contextual bandit is a formal model of learning under exposure constraints. At each step $t$, the learner

1. observes a context $x_t$,
2. chooses an action $a_t$,
3. observes the reward of the chosen action only.

Many recommendation surfaces have this structure, since the system observes rewards only for the items it shows.

Li, Chu, Langford, and Schapire apply this model to personalized news recommendation with the LinUCB algorithm and report a **12.5% click lift** over a context-free bandit baseline on Yahoo! Front Page Today Module traffic. They evaluate offline by replaying logs collected under uniformly random article selection, and show that such random traffic allows any bandit algorithm to be evaluated offline without bias.

## Counterfactual Evaluation

If the logging policy chooses action $a$ with probability $\pi_0(a \mid x)$ (the propensity), then inverse-propensity scoring (IPS) estimates the value of a target policy $\pi$ by reweighting logged rewards:

$$
\hat{V}_{\text{IPS}}(\pi) = \frac{1}{n} \sum_{t=1}^{n} \frac{\pi(a_t \mid x_t)}{\pi_0(a_t \mid x_t)} r_t
$$

With IPS, logged data can evaluate a policy that was never deployed, provided the propensities are known and the logging policy gives nonzero probability to every action the target policy takes. Li, Chen, Kleban, and Gupta use such estimators on search logs to run many A/B tests offline, screening candidate models before any of them receives live traffic.

The estimator is unbiased under those conditions. Taking the expectation over $a_t \sim \pi_0(\cdot \mid x_t)$ and the resulting reward, each term contributes $\sum_a \pi_0(a\mid x)\frac{\pi(a\mid x)}{\pi_0(a\mid x)}r(x,a) = \sum_a \pi(a\mid x) r(x,a) = V(\pi \mid x)$, the true value of $\pi$ at that context. Its variance, however, can be large. If $\pi_0(a\mid x)$ is small for an action to which $\pi$ assigns high probability, the corresponding log line receives a large weight $\pi(a\mid x)/\pi_0(a\mid x)$, and a few such lines can dominate the average.

### Self-Normalized IPS (SNIPS)

The importance weights $w_t = \pi(a_t\mid x_t)/\pi_0(a_t\mid x_t)$ have expectation 1 under the logging policy, so on any finite sample their sum deviates from $n$. IPS divides by $n$ regardless, which makes it not equivariant to a constant shift of the reward: adding $c$ to every reward changes the true value by $c$ but changes the IPS estimate by $c\sum_t w_t / n$. Swaminathan and Joachims show that a learner which maximizes IPS can exploit this, which they call **propensity overfitting**. With positive rewards, the estimate rises when the policy concentrates probability on whichever actions happen to appear in the log (inflating $\sum_t w_t$), and with negative rewards when it avoids them, whether or not either change improves the policy.

The self-normalized (SNIPS) estimator divides by the sum of the weights instead of by $n$:

$$
\hat{V}_{\text{SNIPS}}(\pi) = \frac{\sum_{t=1}^{n} w_t r_t}{\sum_{t=1}^{n} w_t}
$$

SNIPS is a weighted average of the observed rewards, so it always lies within their range and shifts by exactly $c$ when every reward shifts by $c$. As a ratio estimator it is biased at finite $n$, but the bias vanishes as $n$ grows (it is strongly consistent), and its variance is typically lower than that of IPS.

### Direct Method (DM)

The direct method uses no importance weighting. It fits a reward model $\hat{r}(x, a)$ to the logs by regression and estimates the value of a policy by averaging the model's predictions under $\pi$:

$$
\hat{V}_{\text{DM}}(\pi) = \frac{1}{n} \sum_{t=1}^{n} \sum_{a} \pi(a \mid x_t)\, \hat{r}(x_t, a)
$$

DM has low variance because it contains no importance ratio. Its error is bias. If $\hat{r}$ is inaccurate on actions that the logging policy rarely took, which may be the actions that $\pi$ favors, DM reports an incorrect value, and nothing in the estimator signals that the reward model is extrapolating beyond the logged data.

### Doubly Robust (DR) Estimator

Dudík, Langford, and Li combine DM and IPS so that each compensates for the other's source of error. The DR estimator is

$$
\hat{V}_{\text{DR}}(\pi) = \frac{1}{n} \sum_{t=1}^{n} \left[ \hat{r}(x_t, \pi) + \frac{\pi(a_t \mid x_t)}{\pi_0(a_t \mid x_t)} \bigl(r_t - \hat{r}(x_t, a_t)\bigr) \right]
$$

where $\hat{r}(x,\pi) = \sum_a \pi(a\mid x)\hat r(x,a)$. The first term is the DM baseline. The second term is an IPS correction applied to the *residual* between the observed reward and the model's prediction for the action actually taken, instead of to the raw reward.

The name refers to two cases in which the estimator is unbiased. Fix a context $x$, let $a \sim \pi_0(\cdot \mid x)$, and let $r$ have $\mathbb{E}[r \mid x, a] = r(x,a)$, the true expected reward. The expectation of one DR term over the logging policy's action distribution is

$$
\begin{aligned}
&\mathbb{E}_{a, r}\left[\hat r(x,\pi) + \frac{\pi(a\mid x)}{\pi_0(a\mid x)}\bigl(r - \hat r(x,a)\bigr)\right] \\
&\quad= \hat r(x,\pi) + \sum_a \pi_0(a\mid x)\frac{\pi(a\mid x)}{\pi_0(a\mid x)}\bigl(r(x,a) - \hat r(x,a)\bigr) \\
&\quad= \hat r(x,\pi) + \sum_a \pi(a\mid x)\bigl(r(x,a) - \hat r(x,a)\bigr) \\
&\quad= \hat r(x,\pi) + V(\pi\mid x) - \hat r(x,\pi) = V(\pi\mid x)
\end{aligned}
$$

The reward model $\hat r$ cancels regardless of its accuracy, provided $\pi_0(a\mid x) > 0$ wherever $\pi(a\mid x) > 0$. This is the first robustness case: **the propensities are correct, the reward model can be arbitrarily wrong, and the estimator is still unbiased.**

In the second case, the propensities are estimated as $\hat\pi_0$, possibly with bias, and the reward model is exactly correct, $\hat r(x,a) = r(x,a)$. The residual $r_t - \hat r(x_t,a_t)$ then has conditional expectation zero given $(x_t, a_t)$, so the correction term vanishes in expectation whatever weight $\hat\pi_0$ assigns, and the estimate reduces to $\hat r(x,\pi) = V(\pi\mid x)$. This is the second robustness case: **the reward model is correct, the propensities can be wrong, and the estimator is still unbiased.**

Dudík, Langford, and Li also find empirically that DR has lower variance than IPS. An accurate reward model accounts for most of the reward, and the importance weights multiply only the residual, which is typically smaller than the raw reward.

### A Toy Comparison

The following example is synthetic. A logging policy chooses between two actions with $\pi_0(a_1\mid x) = 0.9$ and $\pi_0(a_2\mid x) = 0.1$ for a fixed context $x$, and the true rewards are $r(x,a_1) = 0$ and $r(x,a_2) = 1$. A target policy $\pi$ always picks $a_2$, so the true value is $V(\pi\mid x) = 1$.

Five interactions are logged: four draws of $a_1$ (reward 0) and one draw of $a_2$ (reward 1). In five draws $a_2$ is expected half a time, so this sample contains it at twice its logging rate.

- **IPS**: the $a_2$ row has weight $1/0.1 = 10$ and every $a_1$ row has weight $0/0.9 = 0$, so $\hat V_{\text{IPS}} = \frac{1}{5}(10 \cdot 1) = 2.0$, twice the true value, because the weights sum to 10 instead of their expected value of $n = 5$.
- **SNIPS**: $\hat V_{\text{SNIPS}} = \frac{10 \cdot 1}{10} = 1.0$. Dividing by the realized weight sum removes the overrepresentation of $a_2$.
- **DR** with an inaccurate reward model $\hat r(x,a_1)=0.2$, $\hat r(x,a_2)=0.6$: every row contributes $\hat r(x,\pi) = 0.6$, and the $a_2$ row adds the correction $10 \cdot (1 - 0.6) = 4$, so $\hat V_{\text{DR}} = \frac{1}{5}(5 \cdot 0.6 + 4) = 1.4$. The model accounts for part of the reward, so the inflated weight multiplies a residual of 0.4 instead of a reward of 1.

Had the sample matched the logging rates, with nine $a_1$ rows and one $a_2$ row out of ten, all three estimators would return exactly 1.0. The exact SNIPS result is specific to this sample and does not show that SNIPS is preferable in general.

### Support Mismatch and Effective Sample Size

All three importance-weighted estimators (IPS, SNIPS, DR) require $\pi_0(a\mid x) > 0$ wherever $\pi(a\mid x) > 0$. If the logging policy never took an action that the target policy takes, the ratio $\pi(a\mid x)/\pi_0(a\mid x)$ is undefined and no reweighting recovers the value of that action. If the logging propensity is near zero, the ratio is defined but large, and the estimate depends on a handful of rows.

A diagnostic for this is the effective sample size of the weights,

$$
n_{\text{eff}} = \frac{\left(\sum_t w_t\right)^2}{\sum_t w_t^2},
$$

which equals $n$ when all weights are equal and approaches 1 when a single weight dominates. In the toy sample the weights are $(0, 0, 0, 0, 10)$, so $n_{\text{eff}} = 100/100 = 1$, and the five-row log carries the information of one observation about $\pi$. A small $n_{\text{eff}}$ indicates an unreliable point estimate even when a naive confidence interval computed with $n$ looks narrow.

### Logging-Policy Design

Because these estimators require overlap, the logging policy must be designed for later counterfactual evaluation as well as for the current user experience:

- keep a small randomization floor on every action with nonzero business value, so that $\pi_0(a\mid x)$ never reaches zero
- log the propensity $\pi_0(a_t \mid x_t)$ with every impression, in addition to the action and outcome, since it cannot be reconstructed after the serving logic changes
- prefer stratified or epsilon-greedy exploration over policies with sharp decision boundaries, since sharp boundaries create regions with effectively zero support
- monitor propensity logging as part of the serving schema, since an undetected regression in it invalidates every downstream offline evaluation

## Interleaving and A/B Tests

Interleaving compares two rankers without splitting traffic. For each query, the two rankers' results are merged into one list (for example by team-draft interleaving), and each click is credited to the ranker that contributed the clicked result. In Chapelle, Joachims, Radlinski, and Yue's study on Bing, Yahoo! and arXiv.org search, interleaving agreed with expert relevance judgments, and in five of six Yahoo! comparisons it needed roughly 20 to 380 times fewer queries than an absolute click metric to reach the same confidence, because each impression is a paired comparison and not a between-subjects one.

Interleaving is narrower in scope. It measures which ranker users prefer, a relative judgment made per query, and does not directly measure the effect of a change on revenue, retention or long-run engagement, which an A/B test measures. Counterfactual estimators, interleaving and A/B tests are in increasing order of both cost and fidelity: offline estimators screen candidate models, interleaving confirms a ranking preference with little traffic, and A/B tests validate end-to-end business metrics before a full rollout.

## Marketplace Effects

Many platforms are two-sided marketplaces, in which exposure has economic value for suppliers (sellers, creators, restaurants, drivers, hosts) in addition to its relevance for users. Recommendation then also allocates a scarce resource, user attention, across the market.

Patro et al. find that customer-centric top-$k$ recommendation can distribute exposure very unequally among producers. Such disparities may be unfair to producers and may harm the platform over time by causing suppliers to leave or by reducing user choice.

### Producer Fairness Is Not the Same as Relevance

If the platform always serves the item of highest predicted relevance, head producers tend to receive a growing share of exposure. A marketplace may instead optimize a combination of user relevance, exposure floors, diversity across suppliers and long-run ecosystem health.

FairRec formulates recommendation as a fair allocation problem with a criterion for each side:

- **Producers** receive at least their **maximin share (MMS)** of exposure, $\lfloor mk/n \rfloor$ for $m$ customers, $k$ slots per customer and $n$ producers, which is the exposure each producer would receive under the most even split of the $mk$ slots. With 1,000 customers, 10 slots each and 500 producers, the guarantee is 20 impressions. FairRec guarantees it to at least $n - k$ producers and nonzero exposure to all of them.
- **Customers** receive **envy-free up to one item (EF1)** recommendations: no customer prefers another customer's recommended set to their own once a single item is removed from the other set.

## Distribution Shift Compounds the Feedback Loop

The exposure loop described under [Logged Data Is Policy-Shaped](#logged-data-is-policy-shaped) is a special case of a more general problem, in which a model trained on one distribution is deployed on another, here one that its own decisions helped create. Kuang, Xiong, Cui, Athey, and Li study prediction across unknown environments in which the relationship between features and outcome shifts. Their method learns sample weights that balance each feature against the others, so that the model estimates each feature's partial effect with the others held fixed, and its accuracy degrades less under shift. In the recommender setting, a ranker trained only on exposure-filtered clicks fits feature correlations that held under the previous exposure policy, and these correlations need not persist after a policy change.

Zou, Xia, Ding, Song, Liu, and Yin study a related problem, the horizon of the objective. A ranker trained to predict the next click models engagement myopically. Their FeedRec system formulates feed recommendation as a reinforcement learning problem whose reward combines instant feedback (clicks, orders) with delayed feedback (dwell time, revisits). A supervised single-step objective cannot represent the tradeoff between a recommendation with high immediate engagement and one that raises the probability of a return visit, and a system evaluated only on next-click accuracy can report good results while retention declines.

Counterfactual estimators and interleaving measure a policy change against the current traffic mix. Neither detects a policy that is better on the current distribution and worse once its own exposure decisions have changed that distribution, so longer-horizon metrics should be tracked even when short-term online tests show no regression.

## What to Measure

A recommender evaluated only on click metrics tends to overfit them. A broader metric set includes:

- short-term engagement
- retention or downstream value
- calibration
- exposure concentration
- tail coverage
- creator or seller-side outcomes

These metrics complement A/B tests and do not replace them. They reduce the risk that the offline evaluation loop reports incorrect conclusions with high confidence.

## Related Notes

- [[ml/recommender-systems/ranking-objectives|Ranking Objectives and Implicit Feedback]]
- [[ml/recommender-systems/retrieval-and-ranking|Retrieval and Ranking]]
- [[ml/recommender-systems/predicting-clicks-on-ads-at-facebook|Practical Lessons from Predicting Clicks on Ads at Facebook]]
- [[math/probability/probability-expectation-concentration|Probability, Expectation, and Concentration]]

## Sources

- [Li et al. (2010), A Contextual-Bandit Approach to Personalized News Article Recommendation](https://arxiv.org/pdf/1003.0146)
- [Li et al. (2014), Counterfactual Estimation and Optimization of Click Metrics for Search Engines](https://arxiv.org/pdf/1403.1891)
- [Chaney, Stewart, and Engelhardt (2018), How Algorithmic Confounding in Recommendation Systems Increases Homogeneity and Decreases Utility](https://arxiv.org/pdf/1710.11214)
- [Patro et al. (2020), FairRec](https://arxiv.org/pdf/2002.10764)
- [Dudík, Langford, and Li (2011), Doubly Robust Policy Evaluation and Learning](https://arxiv.org/pdf/1103.4601)
- [Swaminathan and Joachims (2015), The Self-Normalized Estimator for Counterfactual Learning](https://proceedings.neurips.cc/paper_files/paper/2015/hash/39027dfad5138c9ca0c474d71db915c3-Abstract.html)
- [Chapelle, Joachims, Radlinski, and Yue (2012), Large-Scale Validation and Analysis of Interleaved Search Evaluation](https://www.cs.cornell.edu/people/tj/publications/chapelle_etal_12a.pdf)
- [Kuang et al. (2018), Stable Prediction across Unknown Environments](https://arxiv.org/pdf/1806.06270)
- [Zou et al. (2019), Reinforcement Learning to Optimize Long-term User Engagement in Recommender Systems](https://arxiv.org/pdf/1902.05570)
- [Chen et al. (2020), Bias and Debias in Recommender System: A Survey and Future Directions](https://arxiv.org/pdf/2010.03240)
