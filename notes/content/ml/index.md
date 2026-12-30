---
title: Machine Learning
category: Machine Learning
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: "Where to find what in the machine learning notes, by what you want to do: understand a model, build with one, train a large one, serve it, or make its kernels fast."
---

The notes run from a network of a few dozen weights to servers that answer thousands of people at once. Go in by what you want to do.

- **Understand how a model works.** [[ml/deep-learning/index|Deep learning]] trains small networks and takes them apart. Start here if backpropagation is new to you.
- **Work with text.** [[ml/nlp/index|Natural language processing]] has the older tools that are still in use, such as tokenizers, word vectors and search, and then decoding and prompting.
- **Recommend things to people.** The [[ml/recommender-systems/reading-guide|recommender systems guide]] orders the notes on clicks, retrieval, ranking and the bias in your own logs.
- **Train a large model.** [[ml/training-systems/index|Training systems]] asks how to divide the work among GPUs and what all the waiting costs.
- **Serve a large model.** [[ml/serving-systems/index|Serving systems]] follows a prompt through a server, up to the last word of the answer.
- **Make one piece of code fast.** [[ml/gpu-programming/index|GPU programming]] goes from a single loop to a thousand GPUs.

The last three share one idea: moving numbers usually takes longer than computing with them. [[ml/serving-systems/performance-modeling|Performance Modeling]] is the note to read for that, and the [[systems/performance/index|performance]] and [[hardware/index|hardware]] sections carry it further.
