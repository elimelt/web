---
title: Natural Language Processing
category: Machine Learning
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: What language programs do to one short film review, from cutting it into tokens to writing an answer about it. Each step leads to the note that explains it, with advice on where to start.
sources:
  - title: Speech and Language Processing
    url: https://web.stanford.edu/~jurafsky/slp3/
    type: textbook
---

*Not bad at all, and never boring.* Here is what language programs do to that sentence, and where each step is explained.

1. **Cut it up.** [[ml/nlp/reading/tokenization|Tokenization]] learns from other text which letters belong together. GPT-2 makes nine tokens of this: seven words, a comma and a full stop.
2. **Turn words into numbers.** [[ml/nlp/word-embeddings|Word embeddings and PPMI]] describe a word by the company it keeps, so even opposites come out close.
3. **Judge it.** [[ml/nlp/reading/classification|Naive Bayes]] adds up a weight for each word and is 94% sure that this is a bad review. [[ml/nlp/reading/multinomial-logistic-regression|Logistic regression]] adds up too, but gets its weights by correcting mistakes. [[ml/nlp/reading/neural-networks|Neural networks]] can do more than add, but if the words were averaged first, their order is lost.
4. **Find it.** A search for *gripping film* shares no word with it. [[ml/nlp/reading/information-retrieval|Information retrieval]] shows when to match words or vectors, and how to combine them. [[ml/nlp/missing-link-discovery|Missing-link discovery]] tries both on this site, looking for links it lacks.
5. **Ask a model about it.** [[ml/nlp/prompting|Prompting]] starts from what was wrong with the answer and says what to add.
6. **Write the answer.** A model only gives probabilities for the next token. [[ml/nlp/decoding-strategies|Decoding strategies]] turn them into text, and the likeliest text is often a bad one.

Models that keep word order are under deep learning: [[ml/deep-learning/recurrent-neural-networks|recurrent networks]] and [[ml/deep-learning/decoder-only-transformers|transformers]].

## Where to start

Start with Naive Bayes, which runs in the page and needs little probability. Read logistic regression and word embeddings before neural networks, and information retrieval before missing links. For large language models, go from tokenization to decoding. Prompting stands alone.

Five notes follow chapters of Jurafsky and Martin's [*Speech and Language Processing*](https://web.stanford.edu/~jurafsky/slp3/). In the August 2026 draft they are 2 (tokenization), 4 (logistic regression), 6 (neural networks) and 11 (information retrieval), and Appendix B (Naive Bayes).
