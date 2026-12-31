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
description: "Notes on neural networks: backpropagation, the choice of model size and architecture, convolutional, recurrent, transformer and graph networks, and diffusion models."
---

These notes cover training, the main architectures and what each assumes about its data, and diffusion models. Most include a small trained network that runs in the page.

## Training and model choice

- [[ml/deep-learning/neural-networks-from-scratch|Neural Networks from Scratch]]: backpropagation written by hand in NumPy, checking its gradients, starting weights and step sizes.
- [[ml/deep-learning/modeling-architecture-and-data|Modeling, Architecture, and Data]]: the trade-offs between model size, training tokens, serving compute and labelled examples.

## Architectures by type of data

| Data | Assumption | Note |
| --- | --- | --- |
| Images | Nearby pixels are related, and a pattern means the same at every position | [Convolutional Neural Networks](/ml/deep-learning/convolutional-neural-networks): weight sharing, pooling, receptive fields and residual connections |
| Sequences read in order | The past fits into a state of fixed size | [Recurrent Neural Networks](/ml/deep-learning/recurrent-neural-networks): vanishing gradients, the LSTM, the GRU and Mamba. [Linear Attention and the Delta Rule](/ml/deep-learning/linear-attention): the recurrent layers of some current language models |
| Text to continue | Each token depends only on earlier ones | [Decoder-Only Transformers](/ml/deep-learning/decoder-only-transformers): self-attention, the causal mask and the parts of a GPT-2 block |
| Text to turn into other text | Each output token may depend on the whole source | [Encoder-Decoder Transformers](/ml/deep-learning/encoder-decoder-transformers): cross-attention in a model that rewrites dates |
| Graphs | Neighbouring nodes are alike | [Graph Neural Networks](/ml/deep-learning/graph-neural-networks): classifying papers from their citation links, and when the links help |

The encoder-decoder note is easier after the recurrent one, because attention was introduced to improve a recurrent translator. For the sizes and costs of a current large model, see [[ml/serving-systems/transformers|the Llama architecture and its cost]].

## Generative models

- [[ml/deep-learning/diffusion-models|Diffusion Models]]: generating samples by removing noise step by step, training the denoiser, and guidance.

## Notebooks

- [A multilayer perceptron on the MNIST digits](/ml/deep-learning/mlp-from-scratch-on-mnist.ipynb), and [its gradients checked against automatic differentiation](/ml/deep-learning/checking-manual-gradients-against-autodiff-on-mnist.ipynb)
- [A character RNN](/ml/deep-learning/character-level-rnn-on-wikitext-2.ipynb)
- [A small transformer](/ml/deep-learning/decoder-only-transformer-on-wikitext-2.ipynb)
- [Graph networks](/ml/deep-learning/graph-neural-networks.ipynb)
