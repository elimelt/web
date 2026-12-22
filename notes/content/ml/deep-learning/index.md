---
title: Deep Learning
category: Deep Learning
tags:
  - deep learning
  - neural networks
  - transformers
  - cnn
  - rnn
  - diffusion
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Index of the deep learning notes, covering neural-network derivations from first principles, model-design choices, and the major architecture families.
sources:
  - title: Rumelhart, Hinton, and Williams (1986), Learning Representations by Back-Propagating Errors
    url: https://www.nature.com/articles/323533a0
    type: paper
  - title: Vaswani et al. (2017), Attention Is All You Need
    url: https://arxiv.org/abs/1706.03762
    type: paper
  - title: LeCun et al. (1998), Gradient-Based Learning Applied to Document Recognition
    url: https://yann.lecun.com/exdb/publis/pdf/lecun-98.pdf
    type: paper
  - title: Ho, Jain, and Abbeel (2020), Denoising Diffusion Probabilistic Models
    url: https://arxiv.org/abs/2006.11239
    type: paper
---

Every model in the deep learning notes, from an MLP on MNIST to a diffusion model on 2D point clouds, is a neural network fitted to data by gradient-based minimization of a loss function. Deep learning is that fitting for networks with many layers, treated as a modeling discipline. The derivation of a network from first principles and the design choices made before the first training run apply to every architecture. The architecture families recur across language, vision, sequence modeling and generative modeling.

A model's mathematics and its implementation appear side by side. The forward equations and the backpropagation view or training objective come with a small NumPy implementation that exposes the mechanics. A more idiomatic PyTorch implementation follows, often with `einops` for shape clarity.

## Reading Path

1. [[ml/deep-learning/neural-networks-from-scratch|Neural Networks from Scratch]]
2. [[ml/deep-learning/modeling-architecture-and-data|Modeling, Architecture, and Data]]
3. [[ml/deep-learning/recurrent-neural-networks|Recurrent Neural Networks]]
4. [[ml/deep-learning/convolutional-neural-networks|Convolutional Neural Networks]]
5. [[ml/deep-learning/decoder-only-transformers|Decoder-Only Transformers]]
6. [[ml/deep-learning/encoder-decoder-transformers|Encoder-Decoder Transformers]]
7. [[ml/deep-learning/diffusion-models|Diffusion Models]]
8. [[ml/deep-learning/graph-neural-networks|Graph Neural Networks]]

## Notes

- Foundations: [[ml/deep-learning/neural-networks-from-scratch|neural networks from scratch]]
- Design choices: [[ml/deep-learning/modeling-architecture-and-data|modeling, architecture, and data]]
- Sequence models:
  - [[ml/deep-learning/recurrent-neural-networks|recurrent neural networks]]
  - [[ml/deep-learning/decoder-only-transformers|decoder-only transformers]]
  - [[ml/deep-learning/encoder-decoder-transformers|encoder-decoder transformers]]
- Vision and generative models:
  - [[ml/deep-learning/convolutional-neural-networks|convolutional neural networks]]
  - [[ml/deep-learning/diffusion-models|diffusion models]]
- Structured domains: [[ml/deep-learning/graph-neural-networks|graph neural networks]]

## Executable Companions

- [[ml/deep-learning/neural-networks-from-scratch|Neural networks from scratch]] includes an MNIST training experiment and a separate manual-gradient check against autodiff.
- [[ml/deep-learning/recurrent-neural-networks|Recurrent neural networks]] includes a character-level WikiText-2 experiment.
- [[ml/deep-learning/decoder-only-transformers|Decoder-only transformers]] includes a small causal language-model training and attention experiment.

## Sources

- [Rumelhart, Hinton, and Williams (1986), Learning Representations by Back-Propagating Errors](https://www.nature.com/articles/323533a0)
- [Vaswani et al. (2017), Attention Is All You Need](https://arxiv.org/abs/1706.03762)
- [LeCun et al. (1998), Gradient-Based Learning Applied to Document Recognition](https://yann.lecun.com/exdb/publis/pdf/lecun-98.pdf)
- [Ho, Jain, and Abbeel (2020), Denoising Diffusion Probabilistic Models](https://arxiv.org/abs/2006.11239)
