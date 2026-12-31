---
title: Machine Learning
category: Machine Learning
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: "The six sections of the machine learning notes and what each covers: deep learning, natural language, recommender systems, training systems, serving systems and GPU programming."
---

Start with deep learning if backpropagation or transformers are new to you. The other sections can be read in any order.

- [[ml/deep-learning/index|Deep learning]]: backpropagation, the main network architectures and diffusion models, most of them shown on a small trained network.
- [[ml/nlp/index|Natural language processing]]: tokenization, word vectors, text classification and search, then decoding and prompting.
- [[ml/recommender-systems/reading-guide|Recommender systems]]: retrieval, ranking, click prediction and the bias in logged data, in a suggested reading order.
- [[ml/training-systems/index|Training systems]]: how the training of a large model is divided among GPUs, what the communication costs, and fine-tuning.
- [[ml/serving-systems/index|Serving systems]]: batching, reuse of the KV cache (the keys and values that attention has computed), quantization and speculative decoding, for running a large language model for many users.
- [[ml/gpu-programming/index|GPU programming]]: how a GPU schedules threads, writing kernels in CUDA and Triton, and communication between GPUs.

In the last three, moving data often takes longer than computing with it. [[ml/serving-systems/performance-modeling|Performance Modeling]] shows how to calculate which of the two limits a program, and the sections on [[systems/performance/index|performance]] and [[hardware/index|hardware]] cover the causes.
