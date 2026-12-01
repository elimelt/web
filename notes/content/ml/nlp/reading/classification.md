---
title: Classification with Multinomial Naive Bayes
aliases:
  - natural-language-processing/reading/classification
category: Natural Language Processing
tags:
  - classification
  - naive bayes
  - multinomial naive bayes
  - text classification
  - bag of words
  - laplace smoothing
date: 2025-02-12
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Multinomial Naive Bayes for text classification, covering the bag-of-words representation, the conditional independence assumption, Laplace-smoothed training, a worked sentiment example, and evaluation with precision, recall and F1.
sources:
  - title: Jurafsky & Martin, Speech and Language Processing (3rd ed. draft), Appendix B, Naive Bayes Classification
    url: https://web.stanford.edu/~jurafsky/slp3/B.pdf
    type: textbook
---

Multinomial Naive Bayes is a probabilistic text classifier that applies Bayes' rule under the assumption that the features of a document are conditionally independent given its class. The treatment follows Jurafsky & Martin, [SLP3 Appendix B](https://web.stanford.edu/~jurafsky/slp3/B.pdf).

The independence assumption reduces the likelihood of a document to a product of per-word probabilities, each estimated by counting words in the training data. Naive Bayes is generative: it models $P(d|c)P(c)$, how each class produces documents, and inverts that with Bayes' rule. [[ml/nlp/reading/multinomial-logistic-regression|Multinomial logistic regression]] is the discriminative counterpart, which models $P(c|d)$ directly.

## Setup

A classifier maps an input document $d$ to a class $c$ from a fixed set $C$, such as positive and negative sentiment or spam and not spam. In the supervised setting it is trained on $N$ hand-labeled documents $\{(d_1, c_1), \ldots, (d_N, c_N)\}$.

## Multinomial Naive Bayes

For a document $d$, the classifier outputs the class $\hat{c}$ that maximizes the posterior $P(c|d)$:

$$
\begin{aligned}
\hat{c} &= \arg \max_{c \in C} P(c|d) \\
  &= \arg \max_{c \in C} \frac{P(d|c)P(c)}{P(d)}
\end{aligned}
$$

$P(d|c)$ is the likelihood and $P(c)$ is the prior. $P(d)$ is the same for every class, so it drops out of the argmax. Writing the document as features $f_1, f_2, \ldots, f_n$:

$$
\hat{c} = \arg \max_{c \in C} P(f_1, f_2, \ldots, f_n | c)P(c)
$$

### Two simplifying assumptions

Estimating the joint likelihood $P(f_1, \ldots, f_n | c)$ directly is infeasible: a vocabulary $V$ allows $|V|^n$ documents of length $n$, and almost none occur in training. Two assumptions make it tractable.

The **bag-of-words** assumption treats a document as an unordered multiset of words: counts are kept and positions discarded, so "good, not bad" and "bad, not good" have the same representation. The **naive Bayes** assumption is that the words are conditionally independent given the class, so the likelihood factors:

$$
P(f_1, f_2, \ldots, f_n | c) = \prod_{i=1}^n P(f_i | c)
$$

With the word at each position $i$ as the feature, this gives:

$$
c_{\text{NB}} = \arg \max_{c \in C} P(c) \prod_{i=1}^n P(w_i | c)
$$

A product of many small probabilities underflows in floating point, so the computation runs in log space, which preserves the argmax because log is monotonic:

$$
c_{\text{NB}} = \arg \max_{c \in C} \left[ \log P(c) + \sum_{i=1}^n \log P(w_i | c) \right]
$$

Each class score is then a sum of word counts weighted by $\log P(w|c)$, plus a bias $\log P(c)$, so Naive Bayes is a linear classifier, as logistic regression is; they differ in how the weights are fit.

### Training

The prior is estimated as the fraction of training documents with class $c$:

$$
\hat{P}(c) = \frac{N_c}{N_{\text{doc}}}
$$

The maximum likelihood estimate of the word likelihood counts over the concatenation of all training documents in class $c$:

$$
\hat{P}(w_i | c) = \frac{count(w_i, c)}{\sum_{w \in V} count(w, c)}
$$

This estimate is zero for any word that never appears with class $c$ in training. A single zero factor makes the whole product zero, so one such word rules out class $c$ whatever the other words are. Laplace (add-one) smoothing adds one to every count, which adds $|V|$ to the denominator:

$$
\hat{P}(w_i | c) = \frac{count(w_i, c) + 1}{\sum_{w \in V} count(w, c) + |V|}
$$

A test word that is not in $V$ has no estimate for any class, so it is dropped before scoring.

```text
function TRAIN_NAIVE_BAYES(D, C) returns V, logprior, loglikelihood
  Ndoc = number of documents in D
  V = vocabulary of D
  for each class c ∈ C do
    Nc = number of documents from D in class c
    logprior[c] = log(Nc / Ndoc)
    bigdoc[c] = concat(d ∈ D where d.class = c)
    for each word w ∈ V do
      count[w, c] = number of times w appears in bigdoc[c]
      loglikelihood[w, c] = log [(count[w, c] + 1) / (sum_{w' ∈ V} count[w', c] + |V|)]

  return logprior, loglikelihood, V

function TEST_NAIVE_BAYES(testdoc, logprior, loglikelihood, C, V) returns best_c
  for each class c ∈ C do
    sum[c] = logprior[c]
    for each position i in testdoc do
      word = testdoc[i]
      if word ∈ V then
        sum[c] = sum[c] + loglikelihood[word, c]

  return argmax_c sum[c]
```

### Worked example

The sentiment example in SLP3 Section B.3 has three negative training documents ("just plain boring", "entirely predictable and lacks energy", "no surprises and very few laughs") and two positive ones ("very powerful", "the most fun film of the summer").

The priors are $P(-) = 3/5$ and $P(+) = 2/5$. The vocabulary has 20 word types, the negative documents contain 14 tokens and the positive documents contain 9, so the smoothed denominators are $14 + 20 = 34$ and $9 + 20 = 29$.

The test document is "predictable with no fun". The word "with" does not occur in training, so it is dropped. "Predictable" and "no" each occur once in the negative documents and never in the positive ones, giving smoothed likelihoods $2/34$ and $1/29$; "fun" occurs once in the positive documents only, giving $1/34$ and $2/29$:

$$
\begin{aligned}
P(-)\,P(d|-) &= \tfrac{3}{5} \cdot \tfrac{2 \cdot 2 \cdot 1}{34^3} \approx 6.1 \times 10^{-5} \\
P(+)\,P(d|+) &= \tfrac{2}{5} \cdot \tfrac{1 \cdot 1 \cdot 2}{29^3} \approx 3.3 \times 10^{-5}
\end{aligned}
$$

The classifier predicts negative. Without smoothing both scores would be zero, since each class has a test word it never saw.

### Evaluation

Against gold (human-assigned) labels, a confusion matrix counts true positives (TP), false positives (FP) and false negatives (FN) for a class of interest. Precision is the fraction of predicted positives that are correct, recall is the fraction of actual positives the classifier finds, and $F_1$ is their harmonic mean:

$$
P = \frac{TP}{TP + FP}, \qquad R = \frac{TP}{TP + FN}, \qquad F_1 = \frac{2PR}{P + R}
$$

Accuracy is uninformative when the class of interest is rare. If 1% of messages are spam, a classifier that never predicts spam is 99% accurate and has spam recall 0. With more than two classes, macroaveraging computes precision and recall per class and averages them, so each class counts equally; microaveraging pools all decisions into one confusion matrix, so frequent classes dominate.

## Sources

- [Jurafsky & Martin, Speech and Language Processing (3rd ed. draft), Appendix B: Naive Bayes Classification](https://web.stanford.edu/~jurafsky/slp3/B.pdf)
