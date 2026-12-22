---
title: Natural Language Processing
category: Natural Language Processing
tags:
  - nlp
  - tokenization
  - classification
  - neural networks
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Overview of the NLP notes, from tokenization and linear classifiers to neural models, prompting and decoding.
sources:
  - title: Speech and Language Processing
    url: https://web.stanford.edu/~jurafsky/slp3/
    type: textbook
---

Before a model can use text, a pipeline has to convert the text into inputs, starting with [[ml/nlp/reading/tokenization|tokenization]]. [[ml/nlp/reading/classification|Classification]] and [[ml/nlp/reading/multinomial-logistic-regression|multinomial logistic regression]] build the first models on those inputs. [[ml/nlp/reading/neural-networks|Neural networks]] treats models with nonlinear decision boundaries, for tasks on which linear boundaries are insufficient.

[[ml/nlp/prompting|Prompting]] and [[ml/nlp/decoding-strategies|decoding strategies]] concern current large language models more than the textbook material. Prompting connects the earlier modeling material to the use of pretrained models through their inputs. Decoding converts a trained model's output distributions into text at inference time.

The pages under `reading/` follow chapters of Jurafsky and Martin's *Speech and Language Processing* (SLP3), whose subject is natural language processing (NLP), the computational analysis and generation of human language.

## Suggested path

- Represent and retrieve text: [[ml/nlp/reading/tokenization|tokenization]], [[ml/nlp/ppmi|PPMI]], [[ml/nlp/word-embeddings|word embeddings]], [[ml/nlp/reading/information-retrieval|information retrieval and the PPMI experiment]]
- Build classifiers: [[ml/nlp/reading/classification|classification]], [[ml/nlp/reading/multinomial-logistic-regression|multinomial logistic regression]]
- Add nonlinear models: [[ml/nlp/reading/neural-networks|neural networks]]
- Use current models: [[ml/nlp/prompting|prompting]], [[ml/nlp/decoding-strategies|decoding strategies]]

## Related notes

- [[ml/deep-learning/recurrent-neural-networks|Recurrent Neural Networks]]
