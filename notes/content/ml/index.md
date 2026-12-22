---
title: Machine Learning
category: Machine Learning
tags:
  - machine learning
  - deep learning
  - nlp
  - recommender systems
  - inference systems
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Map of the machine learning notes, from model architectures and language and recommendation models to the systems and GPUs that train and serve them.
sources:
  - title: Attention Is All You Need
    url: https://arxiv.org/abs/1706.03762
    type: paper
  - title: Deep Residual Learning for Image Recognition
    url: https://arxiv.org/abs/1512.03385
    type: paper
---

Architecture choices in deep learning determine what the language and recommendation models built on them can express, and the constraints of serving a model in turn limit those choices. All of these models come from algorithms that improve at a task by fitting the parameters of a model to data.

[[ml/deep-learning/index|Deep learning]] derives neural networks from first principles and covers the main architecture families. [[ml/nlp/index|NLP]] turns to language representations and textbook modeling ideas, and [[ml/recommender-systems/reading-guide|Recommender systems]] to retrieval, ranking, and feedback signals in personalization.

[[ml/serving-systems/index|Serving systems]] treats the systems side of large-model inference, including memory, batching, decoding and model compression. [[ml/training-systems/index|Training systems]] covers distributed training, parallelism and fine-tuning. Both depend on the GPU hardware model and kernels described in [[ml/gpu-programming/index|GPU programming]].

Large-model serving relies on the same performance reasoning as [[systems/performance/index|performance engineering]] and is subject to the same hardware constraints as those in the [[hardware/index|hardware notes]].

## Sections

- [[ml/deep-learning/index|Deep learning]]
- [[ml/nlp/index|Natural language processing]]
- [[ml/recommender-systems/reading-guide|Recommender systems]]
- [[ml/serving-systems/index|Serving systems]]
- [[ml/training-systems/index|Training systems]]
- [[ml/gpu-programming/index|GPU programming]]

## Sources

- [Vaswani et al. (2017), Attention Is All You Need](https://arxiv.org/abs/1706.03762)
- [He et al. (2015), Deep Residual Learning for Image Recognition](https://arxiv.org/abs/1512.03385)
