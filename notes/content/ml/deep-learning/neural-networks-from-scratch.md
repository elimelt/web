---
title: Neural Networks from Scratch
aliases:
  - /ml/deep-learning/mlp-from-scratch-on-mnist
  - /deep-learning/mlp-from-scratch-on-mnist
  - /ml/deep-learning/checking-manual-gradients-against-autodiff-on-mnist
  - /deep-learning/checking-manual-gradients-against-autodiff-on-mnist
category: Deep Learning
tags:
  - deep learning
  - neural networks
  - backpropagation
  - numpy
  - pytorch
date: 2026-07-31
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Neural networks from first principles, including backpropagation derivations, loss families and output heads, optimizer updates, schedules and clipping, gradient checking, initialization, normalization, regularization, and small implementations in NumPy and PyTorch.
sources:
  - title: Rumelhart, Hinton, and Williams (1986), Learning Representations by Back-Propagating Errors
    url: https://www.nature.com/articles/323533a0
    type: paper
  - title: Goodfellow, Bengio, and Courville, Deep Learning, chapters 6 and 8
    url: https://www.deeplearningbook.org/
    type: book
  - title: Kingma and Ba (2015), Adam - A Method for Stochastic Optimization
    url: https://arxiv.org/abs/1412.6980
    type: paper
  - title: Sutskever et al. (2013), On the importance of initialization and momentum in deep learning
    url: https://proceedings.mlr.press/v28/sutskever13.html
    type: paper
  - title: He et al. (2015), Delving Deep into Rectifiers
    url: https://www.cv-foundation.org/openaccess/content_iccv_2015/papers/He_Delving_Deep_into_ICCV_2015_paper.pdf
    type: paper
  - title: Ioffe and Szegedy (2015), Batch Normalization
    url: https://arxiv.org/abs/1502.03167
    type: paper
  - title: Srivastava et al. (2014), Dropout
    url: https://www.cs.toronto.edu/~rsalakhu/papers/srivastava14a.pdf
    type: paper
---

A feedforward neural network is a parameterized function formed by composing affine maps with elementwise nonlinearities. It is trained by gradient-based minimization of a scalar loss, with the gradient of the loss with respect to every parameter computed by the chain rule (backpropagation).

The training procedure consists of four steps:

- define a computation
- define a scalar loss
- differentiate it with the chain rule
- update parameters

Rumelhart, Hinton, and Williams (1986) showed that this procedure trains multilayer networks whose hidden units learn useful internal representations. Once a network is written as a composition of differentiable operations, the gradient is propagated backward one local Jacobian at a time.

## One Affine Layer

For input $x \in \mathbb{R}^{d_{in}}$, weights $W \in \mathbb{R}^{d_{out} \times d_{in}}$, and bias $b \in \mathbb{R}^{d_{out}}$:

$$
z = Wx + b
$$

This is an affine map. A composition of affine maps is itself affine:

$$
W_2(W_1x + b_1) + b_2 = (W_2W_1)x + (W_2b_1 + b_2)
$$

Nonlinearities between layers are therefore necessary. Without them, a network of any depth computes the same class of functions as a single affine layer.

## A Two-Layer Classifier

For hidden width $h$ and $K$ classes:

$$
\begin{aligned}
z_1 &= W_1x + b_1 \\
a_1 &= \phi(z_1) \\
z_2 &= W_2a_1 + b_2 \\
\hat{y} &= \text{softmax}(z_2)
\end{aligned}
$$

The softmax is

$$
\hat{y}_k = \frac{e^{z_{2,k}}}{\sum_{j=1}^{K} e^{z_{2,j}}}
$$

and for one-hot target $y$ the cross-entropy loss is

$$
\mathcal{L}(\hat{y}, y) = -\sum_{k=1}^{K} y_k \log \hat{y}_k
$$

If the correct class is $c$, this reduces to

$$
\mathcal{L} = -\log \hat{y}_c
$$

## Backpropagation Derivation

The derivative of the loss with respect to the output logits is

$$
\frac{\partial \mathcal{L}}{\partial z_2} = \hat{y} - y
$$

The identity follows from differentiating softmax and cross-entropy together; the remaining derivatives follow from the chain rule.

```mermaid
flowchart LR
    x["x"] --> z1["z1 = W1 x + b1"]
    z1 --> a1["a1 = phi(z1)"]
    a1 --> z2["z2 = W2 a1 + b2"]
    z2 --> yhat["y-hat = softmax(z2)"]
    yhat --> L["loss"]
    L -. "dL/dz2 = y-hat - y" .-> z2
    z2 -. "dL/da1 = W2^T dz2" .-> a1
    a1 -. "dL/dz1 = da1 * phi'(z1)" .-> z1
```

Solid edges are the forward pass; dotted edges carry gradients back through the same nodes.

> [!tip] Backpropagation is local
> Each node requires only the gradient arriving from the layer above and the values it cached during the forward pass. Each weight gradient is the outer product of these two quantities; for example, $\partial \mathcal{L}/\partial W_2 = (\hat{y} - y)a_1^\top$ combines the upstream gradient with the cached input. Because of this locality, the forward pass must store activations, and autodiff frameworks can differentiate any composition of primitives without global analysis.

### Output Layer

Because $z_2 = W_2a_1 + b_2$:

$$
\frac{\partial \mathcal{L}}{\partial W_2}
=
\frac{\partial \mathcal{L}}{\partial z_2}
\frac{\partial z_2}{\partial W_2}
=
(\hat{y} - y)a_1^\top
$$

and

$$
\frac{\partial \mathcal{L}}{\partial b_2} = \hat{y} - y
$$

The hidden activation receives

$$
\frac{\partial \mathcal{L}}{\partial a_1}
=
W_2^\top(\hat{y} - y)
$$

### Hidden Layer

Since $a_1 = \phi(z_1)$:

$$
\frac{\partial \mathcal{L}}{\partial z_1}
=
\frac{\partial \mathcal{L}}{\partial a_1} \odot \phi'(z_1)
$$

For ReLU,

$$
\phi(z) = \max(0, z),
\qquad
\phi'(z) = \mathbf{1}[z > 0]
$$

so gradient propagates only through active hidden units.

The parameter gradients are then

$$
\frac{\partial \mathcal{L}}{\partial W_1}
=
\frac{\partial \mathcal{L}}{\partial z_1}x^\top,
\qquad
\frac{\partial \mathcal{L}}{\partial b_1}
=
\frac{\partial \mathcal{L}}{\partial z_1}
$$

Other architectures apply the same procedure with more structured Jacobians.

## Batch Form

For batch matrix $X \in \mathbb{R}^{B \times d_{in}}$:

$$
\begin{aligned}
Z_1 &= XW_1^\top + b_1 \\
A_1 &= \phi(Z_1) \\
Z_2 &= A_1W_2^\top + b_2 \\
\hat{Y} &= \text{softmax}(Z_2)
\end{aligned}
$$

With the loss averaged over the $B$ rows and $Y$ the one-hot target matrix, the backward pass is

$$
\begin{aligned}
G_2 &= (\hat{Y} - Y)/B \\
\partial \mathcal{L}/\partial W_2 &= G_2^\top A_1,\; \partial \mathcal{L}/\partial b_2 = \textstyle\sum_{\text{rows}} G_2 \\
G_1 &= (G_2W_2) \odot \phi'(Z_1) \\
\partial \mathcal{L}/\partial W_1 &= G_1^\top X,\; \partial \mathcal{L}/\partial b_1 = \textstyle\sum_{\text{rows}} G_1
\end{aligned}
$$

Each weight gradient sums the per-example outer products over the batch. These lines map one to one onto the [NumPy implementation](#numpy-implementation).

## Output Heads and Loss Families

When the output head is matched to the loss, the gradient with respect to the logits reduces to prediction minus target ([Deep Learning ch. 6.2](https://www.deeplearningbook.org/contents/mlp.html)). Softmax with cross-entropy is one of three canonical pairings.

| Task | Head | Loss | $\partial \mathcal{L} / \partial z$ |
|---|---|---|---|
| Regression | linear, $\hat{y} = z$ | MSE $\frac{1}{2}(\hat{y} - y)^2$ | $z - y$ |
| Binary classification | sigmoid, $\hat{y} = \sigma(z)$ | BCE $-y\log\hat{y} - (1-y)\log(1-\hat{y})$ | $\sigma(z) - y$ |
| Multiclass | softmax | cross-entropy $-\sum_k y_k \log \hat{y}_k$ | $\hat{y} - y$ |

Each row is the negative log-likelihood of a distribution family (Gaussian, Bernoulli, multinomial) under its canonical parameterization; the simple form of the gradient follows from this correspondence.

For the binary case, with $\hat{y} = \sigma(z)$ and $\sigma'(z) = \sigma(z)(1 - \sigma(z))$:

$$
\frac{\partial \mathcal{L}}{\partial z}
= \left( -\frac{y}{\hat{y}} + \frac{1-y}{1-\hat{y}} \right) \hat{y}(1 - \hat{y})
= -y(1 - \hat{y}) + (1-y)\hat{y}
= \sigma(z) - y
$$

The $\hat{y}(1-\hat{y})$ factor from the sigmoid cancels the denominators from the log loss. For numerical stability the loss is computed from logits (`CrossEntropyLoss`, `binary_cross_entropy_with_logits`), which never evaluates the $\log$ of a saturated sigmoid or softmax. Pairing MSE with a sigmoid head instead leaves a $\sigma'(z)$ factor in the gradient that vanishes whenever the unit saturates, which slows training.

## Optimizer Updates

The `step` method of the [NumPy implementation](#numpy-implementation) implements plain SGD, $\theta \leftarrow \theta - \alpha g$. Momentum and Adam extend it; [[math/optimization/numerical-optimization|Numerical Optimization for Machine Learning]] treats both in depth, with conditioning theory and a measured comparison.

Momentum accumulates a velocity, so that gradient components with a consistent sign add across steps and oscillating components cancel:

$$
v \leftarrow \mu v - \alpha g, \qquad \theta \leftarrow \theta + v
$$

with $\mu$ typically 0.9 ([Sutskever et al. 2013](https://proceedings.mlr.press/v28/sutskever13.html) raise it on a schedule from 0.5 to a cap of up to 0.999). [Adam](https://arxiv.org/abs/1412.6980) keeps per-parameter moving averages of the gradient and its square, corrects their zero-initialization bias, and scales each coordinate's step:

$$
\begin{aligned}
m &\leftarrow \beta_1 m + (1-\beta_1) g, \qquad & \hat{m} &= m / (1 - \beta_1^t) \\
v &\leftarrow \beta_2 v + (1-\beta_2) g^2, & \hat{v} &= v / (1 - \beta_2^t) \\
\theta &\leftarrow \theta - \alpha\, \hat{m} / (\sqrt{\hat{v}} + \epsilon) &&
\end{aligned}
$$

with paper defaults $\alpha = 10^{-3}$, $\beta_1 = 0.9$, $\beta_2 = 0.999$, $\epsilon = 10^{-8}$. On the MLP class of the [NumPy implementation](#numpy-implementation), momentum requires three lines:

```python
def step_momentum(self, grads, state, lr=1e-2, mu=0.9):
    for name in ("W1", "b1", "W2", "b2"):
        state[name] = mu * state.get(name, 0.0) - lr * grads[name]
        setattr(self, name, getattr(self, name) + state[name])
```

## Schedules and Gradient Clipping

A learning-rate schedule varies $\alpha$ over training. Examples are step decay (multiply by 0.1 every $N$ epochs), cosine annealing $\alpha_t = \frac{\alpha_0}{2}(1 + \cos(\pi t/T))$, and a linear warmup over the first few hundred or thousand steps. Warmup matters most with Adam, because its second-moment estimate is computed from few samples early in training and the resulting per-coordinate step sizes have high variance ([Liu et al. 2020](https://arxiv.org/abs/1908.03265)). Gradient clipping bounds the update when a rare, very large gradient occurs, as in recurrent nets ([DL ch. 10.11.1](https://www.deeplearningbook.org/contents/rnn.html)). Clip-by-norm rescales the whole gradient vector when its norm exceeds a threshold $\tau$:

$$
g \leftarrow \begin{cases} g & \lVert g \rVert \le \tau \\ \tau\, g / \lVert g \rVert & \text{otherwise} \end{cases}
$$

which preserves direction, unlike elementwise clip-by-value.

## Gradient Checking

A hand-written backward pass is verified by comparison with a centered finite difference:

$$
\frac{\partial \mathcal{L}}{\partial \theta_i} \approx \frac{\mathcal{L}(\theta_i + h) - \mathcal{L}(\theta_i - h)}{2h}
$$

which has $O(h^2)$ error versus $O(h)$ for the one-sided version. The comparison metric is relative error $|g_a - g_n| / \max(|g_a|, |g_n|)$; per the [CS231n conventions](https://cs231n.github.io/neural-networks-3/), below $10^{-7}$ is excellent for smooth networks, up to $10^{-4}$ is acceptable when ReLU kinks are involved, and above $10^{-2}$ indicates a bug. The check should use float64 (float32 cancellation error alone can reach $10^{-2}$), $h \approx 10^{-5}$ and a few examples, with dropout and other stochastic components disabled.

The following check perturbs one entry of `W1` in the NumPy MLP on a small random float64 problem.

```python
rng = np.random.default_rng(1)
X = rng.normal(size=(16, 8))
y = rng.integers(0, 4, size=16)
model = MLP(8, 32, 4)
_, grads = model.loss_and_grads(X, y)

i, j, h = 1, 2, 1e-5
orig = model.W1[i, j]
model.W1[i, j] = orig + h; lp, _ = model.loss_and_grads(X, y)
model.W1[i, j] = orig - h; lm, _ = model.loss_and_grads(X, y)
model.W1[i, j] = orig
numeric = (lp - lm) / (2 * h)
```

For `W1[1,2]` the analytic and numeric gradients both print as $-0.01410227$, a relative error of $1.2 \times 10^{-9}$; for `W2[1,2]` it is $4.9 \times 10^{-10}$. Over all 420 parameters the largest relative error is $1.0 \times 10^{-7}$ (NumPy 2.5.3), inside the "excellent" band. The loss is smooth except where a ReLU preactivation is zero, and the check reaches such a kink only if a perturbation flips the sign of a preactivation.

## Initialization

Training of very deep networks fails when the scale of activations or gradients grows or shrinks rapidly from layer to layer.

He et al. derive an initialization for rectifier networks that keeps the forward variance roughly stable:

$$
\operatorname{Var}[W_{ij}] = \frac{2}{n_{in}}
$$

so one common choice is

$$
W_{ij} \sim \mathcal{N}\left(0, \frac{2}{n_{in}}\right)
$$

This is He initialization. For a symmetric preactivation, ReLU zeroes half of it, so $\mathbb{E}[a^2] = \tfrac{1}{2}\operatorname{Var}[z]$; the factor of $2$ cancels that halving. The paper trains a 30-layer rectifier network from scratch with this initialization, where Xavier initialization stalls.

## Batch Normalization

Ioffe and Szegedy normalize each activation dimension over the current mini-batch:

$$
\hat{x}^{(k)} = \frac{x^{(k)} - \mathbb{E}_{\mathcal{B}}[x^{(k)}]}
{\sqrt{\operatorname{Var}_{\mathcal{B}}[x^{(k)}] + \epsilon}}
$$

then restore learnable scale and shift:

$$
y^{(k)} = \gamma^{(k)} \hat{x}^{(k)} + \beta^{(k)}
$$

Setting $\gamma^{(k)} = \sqrt{\operatorname{Var}[x^{(k)}] + \epsilon}$ and $\beta^{(k)} = \mathbb{E}[x^{(k)}]$ recovers the original activation, so normalization does not restrict what the layer can represent. At inference, running averages collected during training replace the batch statistics, which is why frameworks have separate training and evaluation modes.

On an ImageNet model the paper reports the same accuracy in **14 times fewer training steps**.

## Dropout

Dropout randomly removes units during training. With drop probability $p$ and an independent mask $m_i \sim \text{Bernoulli}(1-p)$:

$$
\tilde{h} = \frac{m \odot h}{1-p}
$$

Srivastava et al. describe training as sampling from an exponential number of "thinned" subnetworks, and test-time inference as approximating their average with the full network. Masking scales the expected activation by $1-p$; the paper compensates by scaling weights by $1-p$ at test time. The $1/(1-p)$ factor above (inverted dropout, the form frameworks implement) compensates during training instead, so $\mathbb{E}[\tilde{h}] = h$ and inference uses the network unchanged.

They describe dropout as a way to prevent units from **co-adapting too much**. In their experiments, dropping **20% of input units** and **50% of hidden units** worked well.

## Choosing Initialization and Normalization

| Choice | Formula / rule | When |
|---|---|---|
| Xavier/Glorot init | $\operatorname{Var}[W] = \tfrac{2}{n_{in} + n_{out}}$ | tanh or sigmoid activations |
| He init | $\operatorname{Var}[W] = \tfrac{2}{n_{in}}$ | ReLU-family activations |
| Batch norm | normalize per-dimension over the batch | large batches; convolutional nets |
| Layer norm | normalize per-example over features | small/variable batches; transformers |
| L2 / weight decay | add $\tfrac{\lambda}{2}\lVert \theta \rVert^2$ (or decoupled decay) | most networks, alone or with dropout |
| Dropout | Bernoulli mask, $p \approx 0.5$ hidden / $0.2$ input | large fully connected layers |

Normalization layers reduce the sensitivity of training to initialization scale: batch norm output is unchanged when the preceding weights are multiplied by a positive scalar (Ioffe and Szegedy, section 3.3). With adaptive optimizers, an L2 penalty and weight decay are no longer equivalent; [[math/optimization/numerical-optimization|Numerical Optimization]] discusses decoupled weight decay.

## NumPy Implementation

The implementation computes the forward pass, the gradients and the SGD update explicitly. The loss comes from log-probabilities, as recommended under [Output Heads and Loss Families](#output-heads-and-loss-families).

```python
import numpy as np

def relu(x):
    return np.maximum(x, 0.0)

def relu_grad(x):
    return (x > 0).astype(x.dtype)

def log_softmax(logits):
    shifted = logits - logits.max(axis=1, keepdims=True)
    return shifted - np.log(np.exp(shifted).sum(axis=1, keepdims=True))

class MLP:
    def __init__(self, d_in, d_hidden, d_out, seed=0):
        rng = np.random.default_rng(seed)
        self.W1 = rng.normal(0.0, np.sqrt(2 / d_in), size=(d_hidden, d_in))
        self.b1 = np.zeros(d_hidden)
        self.W2 = rng.normal(0.0, np.sqrt(2 / d_hidden), size=(d_out, d_hidden))
        self.b2 = np.zeros(d_out)

    def forward(self, X):
        z1 = X @ self.W1.T + self.b1
        a1 = relu(z1)
        z2 = a1 @ self.W2.T + self.b2
        return log_softmax(z2), (z1, a1)

    def loss_and_grads(self, X, y):
        logp, (z1, a1) = self.forward(X)
        B = X.shape[0]
        loss = -logp[np.arange(B), y].mean()

        one_hot = np.zeros_like(logp)
        one_hot[np.arange(B), y] = 1.0
        dz2 = (np.exp(logp) - one_hot) / B
        dW2 = dz2.T @ a1
        db2 = dz2.sum(axis=0)

        da1 = dz2 @ self.W2
        dz1 = da1 * relu_grad(z1)
        dW1 = dz1.T @ X
        db1 = dz1.sum(axis=0)

        grads = {"W1": dW1, "b1": db1, "W2": dW2, "b2": db2}
        return loss, grads

    def step(self, grads, lr=1e-2):
        self.W1 -= lr * grads["W1"]
        self.b1 -= lr * grads["b1"]
        self.W2 -= lr * grads["W2"]
        self.b2 -= lr * grads["b2"]
```

## PyTorch Implementation

```python
import torch
import torch.nn as nn

class TorchMLP(nn.Module):
    def __init__(self, d_in: int, d_hidden: int, d_out: int):
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(d_in, d_hidden),
            nn.ReLU(),
            nn.Linear(d_hidden, d_out),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.net(x)

model = TorchMLP(128, 256, 10)
logits = model(torch.randn(32, 128))
loss = nn.CrossEntropyLoss()(logits, torch.randint(0, 10, (32,)))
loss.backward()
```

The PyTorch version is shorter because autograd performs the computation derived under [Backpropagation Derivation](#backpropagation-derivation).

## Executable Experiments

The first notebook trains the NumPy model on MNIST and shows the loss curve and sample predictions.

[Run the MLP-from-scratch experiment](/ml/deep-learning/mlp-from-scratch-on-mnist.ipynb)

The second isolates softmax regression so the symbolic gradient, finite differences, and PyTorch autograd can be compared on the same real minibatch.

[Check manual gradients against autodiff](/ml/deep-learning/checking-manual-gradients-against-autodiff-on-mnist.ipynb)

## Summary

- Backpropagation is repeated local application of the chain rule.
- When the output head is matched to the loss, the gradient with respect to the logits is prediction minus target.
- A hand-written backward pass should be gradient-checked before it is used.
- He initialization keeps activation variance roughly constant across ReLU layers; normalization layers make training less sensitive to that scale.
- Batch norm and dropout behave differently in training and inference.

## Related Notes

- [[ml/deep-learning/modeling-architecture-and-data|Modeling, Architecture, and Data]]
- [[ml/deep-learning/convolutional-neural-networks|Convolutional Neural Networks]]
- [[ml/deep-learning/decoder-only-transformers|Decoder-Only Transformers]]
- [[ml/deep-learning/recurrent-neural-networks|Recurrent Neural Networks]]
- [[math/optimization/numerical-optimization|Numerical Optimization for Machine Learning]]
- [[math/matrix-calculus|Matrix Calculus for Machine Learning]]

## Sources

- [Rumelhart, Hinton, and Williams (1986), Learning Representations by Back-Propagating Errors](https://www.nature.com/articles/323533a0)
- [He et al. (2015), Delving Deep into Rectifiers](https://www.cv-foundation.org/openaccess/content_iccv_2015/papers/He_Delving_Deep_into_ICCV_2015_paper.pdf)
- [Ioffe and Szegedy (2015), Batch Normalization](https://arxiv.org/abs/1502.03167)
- [Srivastava et al. (2014), Dropout](https://www.cs.toronto.edu/~rsalakhu/papers/srivastava14a.pdf)
- [Goodfellow, Bengio, and Courville, Deep Learning, chapters 6, 8, and 10](https://www.deeplearningbook.org/)
- [Kingma and Ba (2015), Adam: A Method for Stochastic Optimization](https://arxiv.org/abs/1412.6980)
- [Sutskever et al. (2013), On the importance of initialization and momentum in deep learning](https://proceedings.mlr.press/v28/sutskever13.html)
- [CS231n, Neural Networks Part 3: Gradient checks](https://cs231n.github.io/neural-networks-3/)
