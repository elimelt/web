---
title: Multinomial Logistic Regression
aliases:
  - natural-language-processing/reading/multinomial-logistic-regression
category: Natural Language Processing
tags:
  - classification
  - multinomial logistic regression
  - machine-learning
date: 2025-01-05
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Softmax over linear class scores, its relation to binary logistic regression and Naive Bayes, a worked example, and training with cross-entropy.
sources:
  - title: Jurafsky & Martin, SLP3 draft, chapter 4
    url: https://web.stanford.edu/~jurafsky/slp3/4.pdf
    type: textbook
  - title: Ng & Jordan, NIPS 2001
    url: https://papers.nips.cc/paper/2001/hash/7b7a53e239400a13bd6be6c91c4f6c4e-Abstract.html
    type: paper
---

Multinomial logistic regression is a discriminative classifier that models the conditional distribution of a class label given an input as the softmax of class-specific linear functions of the input's features. The treatment follows chapter 4 of Jurafsky and Martin's [SLP3](https://web.stanford.edu/~jurafsky/slp3/4.pdf).

Each class has a weight vector, each weight vector gives the input a score, and softmax turns the scores into probabilities that sum to one. It is the discriminative counterpart of [[ml/nlp/reading/classification|multinomial Naive Bayes]], and [[ml/nlp/reading/neural-networks|feedforward neural networks]] generalize it by inserting nonlinear layers before the softmax.

## Classification setup

A text classifier maps a string over a vocabulary $\mathcal{V}$ to a label in a finite set $\mathcal{L}$:

$$
\text{classify} : \mathcal{V}^* \rightarrow \mathcal{L}
$$

$\mathcal{V}^*$ is the set of all finite word sequences. Random variables $X$ over $\mathcal{V}^*$ and $Y$ over $\mathcal{L}$ have an unknown joint distribution $p(X, Y)$ from which labeled data are drawn.

## The model

A feature function maps the input to a vector $\phi(x) \in \mathbb{R}^d$ such as word counts. Each class $y$ has a weight vector $w_y \in \mathbb{R}^d$. The model scores each class with $w_y \cdot \phi(x)$ and normalizes the scores with softmax:

$$
p(Y = y \mid X = x) = \frac{\exp(w_y \cdot \phi(x))}{\sum_{y' \in \mathcal{L}} \exp(w_{y'} \cdot \phi(x))}
$$

A constant feature equal to $1$ supplies a per-class bias, matching the $\text{softmax}(W\phi(x) + b)$ form in SLP3. Softmax preserves order, so prediction picks the class with the highest score.

Adding one vector to every $w_y$ leaves the probabilities unchanged, so only differences between weight vectors matter. With two classes the model is binary logistic regression:

$$
p(Y = 1 \mid x) = \sigma\big((w_1 - w_0) \cdot \phi(x)\big)
$$

### Example

Take three sentiment classes and features $\phi(x) = (n_+, n_-, 1)$: counts of positive- and negative-lexicon words, plus the bias feature. The review "great acting, awful ending, great score" has $\phi(x) = (2, 1, 1)$. With weights $w_{\text{pos}} = (2, -1.5, 0)$, $w_{\text{neg}} = (-1.5, 2, 0)$ and $w_{\text{neu}} = (0, 0, 1)$, the scores are $2.5$, $-1$ and $1$. Their exponentials $12.18$, $0.37$ and $2.72$ sum to $15.27$, giving probabilities $0.798$, $0.024$ and $0.178$.

### Discriminative and generative classifiers

The model is discriminative: it estimates $p(Y \mid X)$ directly. Naive Bayes is generative, modeling $p(X, Y) = p(X \mid Y)\,p(Y)$ with features conditionally independent given the class, so a duplicated feature counts its evidence twice. Logistic regression fits all weights jointly, so identical features split one weight. [Ng & Jordan (2001)](https://papers.nips.cc/paper/2001/hash/7b7a53e239400a13bd6be6c91c4f6c4e-Abstract.html) found that Naive Bayes, despite its higher asymptotic error, often approaches it with fewer examples, so it can be more accurate on small training sets.

## Training

Training minimizes the cross-entropy loss, the negative conditional log-likelihood of the labeled examples $(x_i, y_i)$:

$$
L(W) = -\sum_{i=1}^{N} \log p(y_i \mid x_i).
$$

Its gradient for class $k$ is predicted minus true probability, times the features (SLP3 eq. 4.41):

$$
\nabla_{w_k} L = \sum_{i=1}^{N} \big(p(k \mid x_i) - \mathbb{1}[y_i = k]\big)\, \phi(x_i)
$$

A gradient step lowers each wrong class's score in proportion to its probability and raises the correct class's score. In the example, if the gold label is neutral, the loss is $-\log 0.178 = 1.73$, and one step of size $0.1$ raises $p(\text{neu} \mid x)$ to $0.360$.

The loss is convex in $W$, so every local minimum is global. A minimum need not exist. If some weights classify every training example correctly, scaling them up drives the loss toward zero and the weights diverge. An L2 penalty $\lambda \sum_y \lVert w_y \rVert_2^2$ prevents this by making the loss strictly convex with a unique minimizer; an L1 penalty $\lambda \sum_y \lVert w_y \rVert_1$ favors many weights exactly zero.

## Sources

- [Jurafsky & Martin, SLP3 draft, chapter 4](https://web.stanford.edu/~jurafsky/slp3/4.pdf)
- [Ng & Jordan, On Discriminative vs. Generative Classifiers](https://papers.nips.cc/paper/2001/hash/7b7a53e239400a13bd6be6c91c4f6c4e-Abstract.html)
