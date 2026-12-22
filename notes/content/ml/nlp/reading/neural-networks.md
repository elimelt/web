---
title: Feedforward Neural Networks
aliases:
  - natural-language-processing/reading/neural-networks
category: Natural Language Processing
tags:
  - neural networks
  - machine-learning
  - natural language processing
  - deep learning
  - feedforward
  - backpropagation
date: 2025-01-14
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Feedforward neural networks as NLP classifiers, following SLP3 chapter 7, from activation functions and the XOR problem to layer notation and dimensionality, cross-entropy loss and backpropagation.
sources:
  - title: Jurafsky & Martin, Speech and Language Processing (3rd ed. draft, January 2025), Chapter 7, Neural Networks
    url: https://web.stanford.edu/~jurafsky/slp3/7.pdf
    type: textbook
---

A single perceptron cannot compute XOR, but a network with one hidden layer of two ReLU units can ([[#The XOR Problem]]). That network is a small feedforward neural network. Its computational units are arranged in layers, the output of each layer is the input to the next, and the connections form no cycles. Each unit applies a nonlinear activation function to a weighted sum of its inputs plus a bias.

On the same [[ml/nlp/reading/classification|classification]] problems as [[ml/nlp/reading/multinomial-logistic-regression|multinomial logistic regression]], a network with nonlinear hidden layers can represent decision boundaries that are not linear in the input. It also learns a representation of the input from data, in place of hand-crafted features. Chapter 7 of [SLP3](https://web.stanford.edu/~jurafsky/slp3/7.pdf) (January 2025 draft) treats these networks as classifiers for NLP.

## Activation Functions

A single computational unit first computes $z = w \cdot x + b$, a linear function of the input $x$ with weights $w$ and bias $b$. Its output is $y = f(z)$, where $f$ is a nonlinear activation function, typically the sigmoid $\sigma$, $\tanh$, or ReLU.

$$
y = \sigma(z) = \frac{1}{1 + e^{-z}}
$$

SLP3 notes that $\sigma$ is rarely used as an activation in practice. It prefers $\tanh$, which is similar but almost always works better. $\tanh$ is a rescaled sigmoid, $\tanh(z) = 2\sigma(2z) - 1$, with range $(-1, 1)$ instead of $(0, 1)$.

$$
y = \tanh(z) = \frac{e^{z} - e^{-z}}{e^{z} + e^{-z}}
$$

The simplest activation function is the rectified linear unit (ReLU), which is $0$ for negative inputs and the identity for positive inputs.

$$
y = \text{ReLU}(z) = \max(0, z)
$$

For large $|z|$, $\sigma$ and $\tanh$ saturate: the output is close to its limit and the derivative is close to $0$. Backpropagation multiplies such derivatives layer by layer, and the gradient that reaches the early layers shrinks toward $0$, leaving their weights almost unchanged. This is the vanishing gradient problem.

The derivative of ReLU is $1$ for every positive $z$, so ReLU does not saturate on that side, and it is simple to compute.

## The XOR Problem

The perceptron is a unit with a step function as its activation:

$$
y = \begin{cases}
1 & \text{if } w \cdot x + b > 0 \\
0 & \text{otherwise}
\end{cases}
$$

Its decision boundary $w \cdot x + b = 0$ is a line in the input plane, so a single perceptron can compute AND and OR but not XOR. Of the four inputs to XOR, $(x_1, x_2) = (0, 0)$ and $(1, 1)$ are in one class, while $(0, 1)$ and $(1, 0)$ are in the other, and no straight line separates the two classes.

A network with one hidden layer can compute XOR. SLP3 gives a solution with two hidden ReLU units, taken from Goodfellow et al. (2016):

$$
h = \text{ReLU}\left(\begin{bmatrix} 1 & 1 \\ 1 & 1 \end{bmatrix} x + \begin{bmatrix} 0 \\ -1 \end{bmatrix}\right)
$$

$$
y = h_1 - 2h_2
$$

| $x$ | $h$ | $y$ |
| --- | --- | --- |
| $(0, 0)$ | $(0, 0)$ | $0$ |
| $(0, 1)$ | $(1, 0)$ | $1$ |
| $(1, 0)$ | $(1, 0)$ | $1$ |
| $(1, 1)$ | $(2, 1)$ | $0$ |

The hidden layer maps both positive inputs to the same point $h = (1, 0)$, and in $h$ space the classes are linearly separable.

Here the weights are given. In practice backpropagation learns them, and training produces the hidden layer's representation of the input.

## Feedforward Neural Networks

Feedforward networks are sometimes called multilayer perceptrons (MLPs). SLP3 calls the name a misnomer, because a perceptron uses a step function and the units of modern networks use nonlinearities such as ReLU and $\tanh$.

A network's nodes are its input units, hidden units and output units.

### Input units

The vector of input units is $x$, with one node for each feature of the input.

### Hidden layers

A network has one or more layers of hidden units, each with a nonlinear activation function. In a fully connected layer, each unit is connected to every unit in the previous layer and sums over all of its values.

The weights and biases of the units in a layer are combined into a weight matrix $W$ and a bias vector $b$. Element $W_{ji}$ is the weight from the $i$th input unit $x_i$ to the $j$th hidden unit $h_j$. The output of a hidden layer with activation function $f$ is

$$
h = f(W x + b)
$$

#### Dimensionality

The input layer is layer $0$, and $n_0$ is the number of input units, so the input is a column vector $x \in \mathbb{R}^{n_0}$ with shape $n_0 \times 1$.

If the first hidden layer has $n_1$ units, then $W \in \mathbb{R}^{n_1 \times n_0}$, $b \in \mathbb{R}^{n_1}$, and unit $j$ computes

$$
h_j = f\left(\sum_{i=1}^{n_0} W_{ji} x_i + b_j\right)
$$

### Output units

The output layer is the final layer of the network. For $K$ classes its output $\hat{y} \in \mathbb{R}^K$ estimates the probability distribution over classes. The output weight matrix $U$ maps the last hidden layer to scores $z = U h$, and softmax normalizes the scores into a distribution:

$$
\hat{y} = \text{softmax}(z)
$$

$$
\text{softmax}(z)_i = \frac{e^{z_i}}{\sum_{j=1}^K e^{z_j}}
$$

### Comparison with MLR

- A feedforward network has many layers, and a deep network resembles a stack of MLR classifiers.
- Its intermediate layers have nonlinear activation functions. Without them the network would be a linear classifier, since a composition of linear functions is linear.
- In place of selected features, its earlier layers build a representation of the input that is useful to the final layer.

### Notation

- A superscript $[l]$ marks a quantity of layer $l$; for example, $W^{[l]}$ is the weight matrix of layer $l$. Layers are numbered from $1$, and layer $0$ is the input.
- $n_l$ is the number of units in layer $l$.
- $g^{[l]}$ is the activation function of layer $l$, typically $\tanh$ or ReLU for hidden layers and softmax for the output layer.
- $z^{[l]} = W^{[l]} a^{[l-1]} + b^{[l]}$ is the input to the activation function in layer $l$.
- $a^{[l]} = g^{[l]}(z^{[l]})$ is the output of layer $l$, and $a^{[0]} = x$ is the input vector.

For a network with $L$ layers, the forward pass computes $z^{[l]}$ and $a^{[l]}$ for $l = 1, \ldots, L$ and returns $\hat{y} = a^{[L]}$. With $L = 2$:

$$
\begin{aligned}
z^{[1]} &= W^{[1]} a^{[0]} + b^{[1]} \\
a^{[1]} &= g^{[1]}(z^{[1]}) \\
z^{[2]} &= W^{[2]} a^{[1]} + b^{[2]} \\
\hat{y} = a^{[2]} &= g^{[2]}(z^{[2]})
\end{aligned}
$$

```python
def feedforward(x):
  a = x
  for l in range(1, L + 1):
    z = W[l] @ a + b[l]
    a = g[l](z)
  return a
```

### Replacing the Bias

The bias can be folded into the weight matrix by prepending a constant $1$ to each layer's input. With $a^{[l-1]}_0 = 1$, the layer computes $z^{[l]} = W^{[l]} a^{[l-1]}$, and column $0$ of $W^{[l]}$ holds the bias. For the first hidden layer:

$$
h_j = f\left(\sum_{i=0}^{n_0} W_{ji} x_i\right), \qquad x_0 = 1
$$

## FF networks for NLP: Classification

The input can be represented with [[ml/nlp/word-embeddings|word embeddings]] such as word2vec or GloVe instead of manually designed features. Using embeddings learned in advance by another algorithm is called pretraining. A text of $n$ words is pooled into a single input vector $x$ by summing their embeddings or by taking their mean, $x = \frac{1}{n}\sum_{i=1}^n e(w_i)$.

To classify $m$ examples at once, the inputs are packed into a matrix $X \in \mathbb{R}^{m \times d}$, where $d$ is the input dimension and row $i$ is the input $x^{(i)}$. With hidden weights $W \in \mathbb{R}^{d_h \times d}$, bias $b \in \mathbb{R}^{d_h}$ added to every row, and output weights $U \in \mathbb{R}^{K \times d_h}$:

$$
\begin{aligned}
H &= f(X W^\top + b) \\
Z &= H U^\top\\
\hat{Y} &= \text{softmax}(Z)
\end{aligned}
$$

Softmax is applied to each row, and $\hat{Y} \in \mathbb{R}^{m \times K}$ holds one predicted distribution per example. The weights are transposed because examples are rows here, while the single-example equations treat $x$ as a column.

## Training Neural Nets

Training learns the parameters $W^{[l]}$ and $b^{[l]}$ of each layer $l$ that make $\hat{y}$ as close as possible to the true $y$, by gradient descent on a loss.

### Loss Function

The loss is the cross-entropy loss $L_{\text{CE}}(\hat{y}, y)$, as for MLR.

For binary classification with a sigmoid output:

$$
\begin{aligned}
L_{\text{CE}} &= - \log p(y \mid x) \\
&= - \left [ y \log \hat{y} + (1 - y) \log (1 - \hat{y}) \right ]
\end{aligned}
$$

For $K$ classes with a one-hot true label $y$, the sum collapses to the negative log probability of the correct class $c$:

$$
\begin{aligned}
L_{\text{CE}} &= - \sum_{k=1}^K y_k \log \hat{y}_k \\
&= - \log \hat{y}_c = -\log \frac{\exp(z_{c})}{\sum_{j=1}^K \exp(z_j)}
\end{aligned}
$$

### Backpropagation

Backpropagation computes the gradient of the loss with respect to every weight by applying the chain rule backward through the network's computation graph. Each node receives an **upstream** gradient, the gradient of the loss with respect to its output. It computes its **local** gradient, the gradient of its output with respect to each input. The product of the two is the **downstream** gradient it passes to each input.

#### Example

For $L(a, b, c) = c(a + 2b)$, the computation graph has input nodes $a, b, c$ and intermediate nodes $d = 2b$, $e = a + d$ and $L = ce$.

```mermaid
flowchart LR
    a((a)) --> e(("e = a + d"))
    b((b)) --> d(("d = 2b"))
    d --> e
    e --> L(("L = ce"))
    c((c)) --> L
```

The backward pass starts at $L$ with $\partial L / \partial L = 1$. The node $L = ce$ has local gradients $\partial L / \partial e = c$ and $\partial L / \partial c = e$. The node $e = a + d$ passes its upstream gradient unchanged to $a$ and $d$, and $d = 2b$ multiplies it by $2$:

$$
\begin{aligned}
\frac{\partial L}{\partial c} &= e = a + 2b \\
\frac{\partial L}{\partial a} &= \frac{\partial L}{\partial e} \cdot \frac{\partial e}{\partial a} = c \cdot 1 = c \\
\frac{\partial L}{\partial b} &= \frac{\partial L}{\partial e} \cdot \frac{\partial e}{\partial d} \cdot \frac{\partial d}{\partial b} = c \cdot 1 \cdot 2 = 2c
\end{aligned}
$$

With SLP3's values $a = 3$, $b = 1$, $c = -2$, the forward pass gives $d = 2$, $e = 5$, $L = -10$, and the backward pass gives $\partial L / \partial a = -2$, $\partial L / \partial b = -4$ and $\partial L / \partial c = 5$.

In a classifier the same procedure starts at the loss. For a softmax output with cross-entropy loss, the gradient with respect to the output scores is $\partial L / \partial z = \hat{y} - y$ (for a sigmoid output, $\hat{y} - y$ as a scalar). Each layer below multiplies by its local gradients. [[ml/deep-learning/neural-networks-from-scratch#Backpropagation Derivation|Neural Networks from Scratch]] carries the derivation through a hidden layer.

### Learning details

The loss of a neural network is non-convex in its parameters. SLP3 lists these practices for training it:

- Initialize the weights to small random values. Logistic regression can start from all zeros. In a network, hidden units with identical weights compute identical outputs and receive identical gradients, and they stay identical through training.
- Normalize each input feature to mean $0$ and variance $1$.
- Regularize with dropout: during training, replace each unit's output with $0$ with probability $p$ and rescale the remaining outputs of the layer. All units are used at test time.
- Tune hyperparameters on a development set: learning rate, mini-batch size, number of layers and hidden units, choice of activation function, and regularization.

## Related notes

- [[ml/deep-learning/neural-networks-from-scratch|Neural Networks from Scratch]], with a NumPy MLP trained on MNIST and a check of manual gradients against autodiff
- [[ml/nlp/word-embeddings|Word Embeddings]]
- [[ml/deep-learning/recurrent-neural-networks|Recurrent Neural Networks]]

## Sources

- [Jurafsky & Martin, Speech and Language Processing (3rd ed. draft, January 2025), Chapter 7, Neural Networks](https://web.stanford.edu/~jurafsky/slp3/7.pdf)
