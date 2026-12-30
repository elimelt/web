---
title: Deep Learning
category: Machine Learning
tags:
  - neural-networks
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: "Eight notes on neural networks, each built around one question and a small network that runs in the page: how to train one, what to spend on it, and what each family of models assumes about its data."
---

Every note here has a small network that was really trained. Most run in the page, where you can feed them something of your own and see them fail.

**Start with these two.**

1. [[ml/deep-learning/neural-networks-from-scratch|Neural Networks from Scratch]]: write the backward pass by hand, and find the mistake that training hides.
2. [[ml/deep-learning/modeling-architecture-and-data|Modeling, Architecture, and Data]]: what a smaller model, a built-in assumption and a longer run each cost, and which to pay with.

**Then pick by the data you have.** Each kind of network assumes something about its input, and each note tests what the assumption buys.

| The data | The assumption | Note |
| --- | --- | --- |
| Images | A pattern means the same at any place | [Convolutional Neural Networks](/ml/deep-learning/convolutional-neural-networks) |
| A sequence, read in order | A state of fixed size holds what matters | [Recurrent Neural Networks](/ml/deep-learning/recurrent-neural-networks) |
| Text to continue | Look back at everything, never ahead | [Decoder-Only Transformers](/ml/deep-learning/decoder-only-transformers) |
| One text to turn into another | Read the whole source before each word | [Encoder-Decoder Transformers](/ml/deep-learning/encoder-decoder-transformers) |
| Things joined by links | Neighbours are alike | [Graph Neural Networks](/ml/deep-learning/graph-neural-networks) |

[[ml/deep-learning/diffusion-models|Diffusion Models]] stands apart. It is about making new samples, and works with most of the networks above.

The recurrent note helps with the encoder-decoder one, because attention was invented to repair a recurrent translator. The two transformer notes can be read alone. For the sizes of a current large model, go on to [[ml/serving-systems/transformers|What a Llama-style model computes and what it costs]].

Older notebooks to run yourself: [an MLP on MNIST](/ml/deep-learning/mlp-from-scratch-on-mnist.ipynb), [its gradients checked against autodiff](/ml/deep-learning/checking-manual-gradients-against-autodiff-on-mnist.ipynb), [a character RNN](/ml/deep-learning/character-level-rnn-on-wikitext-2.ipynb), [a small transformer](/ml/deep-learning/decoder-only-transformer-on-wikitext-2.ipynb) and [graph networks](/ml/deep-learning/graph-neural-networks.ipynb).
