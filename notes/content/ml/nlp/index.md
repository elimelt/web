---
title: Natural Language Processing
category: Machine Learning
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: "Notes on natural language processing: tokenization, word vectors, text classification, search, decoding and prompting, with a reading order and the matching chapters of Speech and Language Processing."
sources:
  - title: Speech and Language Processing
    url: https://web.stanford.edu/~jurafsky/slp3/
    type: textbook
---

These notes cover how programs represent, classify, search and generate text, from tokenization to prompting a large language model.

## Text as tokens and vectors

- [[ml/nlp/reading/tokenization|Tokenization]]: how byte-pair encoding learns to split text into tokens, splitting by rule, and edit distance.
- [[ml/nlp/word-embeddings|Word embeddings and PPMI]]: word vectors from co-occurrence counts, weighted by positive pointwise mutual information (PPMI), and from word2vec, both based on which words occur near each other, and why opposites get similar vectors.

## Text classification

- [[ml/nlp/reading/classification|Naive Bayes]]: weights from word counts, smoothing, overconfident probabilities, and precision and recall.
- [[ml/nlp/reading/multinomial-logistic-regression|Multinomial logistic regression]]: softmax over several classes, with weights learned from errors.
- [[ml/nlp/reading/neural-networks|Neural networks]]: what a hidden layer adds to a linear model, and why averaging word vectors loses word order.

## Search

- [[ml/nlp/reading/information-retrieval|Information retrieval]]: ranking by shared words (BM25), vector search, how to combine them, and how to score a ranking.
- [[ml/nlp/missing-link-discovery|Missing-link discovery]]: pairs of notes on this site that should link to each other.

## Language models

- [[ml/nlp/decoding-strategies|Decoding strategies]]: how a model's probabilities for the next token become text, with greedy search, beam search and sampling.
- [[ml/nlp/prompting|Prompting]]: few-shot examples, retrieved passages, chain of thought, follow-up questions that the model asks itself (self-ask), and a test for comparing two prompts.

Models that use word order are under deep learning: [[ml/deep-learning/recurrent-neural-networks|recurrent networks]] and [[ml/deep-learning/decoder-only-transformers|transformers]].

<span id="where-to-start"></span>

## Reading order

Naive Bayes is a good first note, since it needs little probability. Logistic regression and word embeddings come before neural networks, and information retrieval before missing-link discovery. For large language models, tokenization comes before decoding. Prompting needs none of the others.

Five notes follow chapters of Jurafsky and Martin's [*Speech and Language Processing*](https://web.stanford.edu/~jurafsky/slp3/). In the August 2026 draft they are:

| Chapter | Note |
| --- | --- |
| 2 | Tokenization |
| 4 | Logistic regression |
| 6 | Neural networks |
| 11 | Information retrieval |
| Appendix B | Naive Bayes |
