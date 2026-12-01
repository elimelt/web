---
title: Matrix Calculus for Machine Learning
category: Mathematics
tags:
  - matrix calculus
  - gradients
  - jacobians
  - hessians
  - optimization
  - backpropagation
date: 2026-08-01
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: draft
description: Gradients, Jacobians and the matrix-calculus identities used in backpropagation, the differential method for matrix arguments, and derivations for affine layers, quadratic forms, least squares, and softmax cross-entropy, verified against PyTorch autograd.
sources:
  - title: Parr and Howard, The Matrix Calculus You Need For Deep Learning
    url: https://explained.ai/matrix-calculus/index.html
    type: paper
  - title: Barnes, Matrix Differentiation (University of Minnesota)
    url: https://atmos.washington.edu/~dennis/MatrixCalculus.pdf
    type: lecture
  - title: Petersen and Pedersen, The Matrix Cookbook
    url: https://www.math.uwaterloo.ca/~hwolkowi/matrixcookbook.pdf
    type: book
  - title: Baydin et al. (2018), Automatic Differentiation in Machine Learning - a Survey
    url: https://arxiv.org/abs/1502.05767
    type: paper
---

Matrix calculus is the differential calculus of functions whose arguments or values are vectors or matrices, with derivatives (gradients, Jacobians and Hessians) arranged as arrays according to a layout convention.

In machine learning its main use is the gradient of a scalar loss with respect to parameter vectors and matrices, which backpropagation computes as a chain of vector-Jacobian products. [[ml/deep-learning/neural-networks-from-scratch|Neural Networks from Scratch]] and [[ml/deep-learning/decoder-only-transformers|Decoder-Only Transformers]] use these identities without derivation.

## Notation and layout

Vectors are columns. For $f: \mathbb{R}^n \to \mathbb{R}^m$ the Jacobian follows numerator layout, the convention in [Parr and Howard](https://explained.ai/matrix-calculus/index.html):

$$
J = \frac{\partial f}{\partial x} \in \mathbb{R}^{m \times n}, \qquad J_{ij} = \frac{\partial f_i}{\partial x_j}.
$$

Row $i$ is the transposed gradient of output $f_i$. For a scalar loss $L: \mathbb{R}^n \to \mathbb{R}$, the Jacobian is a row vector, and the gradient $\nabla L \in \mathbb{R}^n$ is its transpose, a column the same shape as $x$.

The derivative of a scalar with respect to a matrix $W \in \mathbb{R}^{m \times n}$ is written as a gradient, $(\partial L/\partial W)_{ij} = \partial L/\partial W_{ij}$, so $\partial L/\partial W$ has the shape of $W$. Strict numerator layout would give the $n \times m$ transpose; autodiff frameworks return the gradient shape. Checking that each gradient has the shape of its variable detects many derivation errors, though not a missing transpose of a square matrix. The Hessian $\nabla^2 L \in \mathbb{R}^{n \times n}$ is the Jacobian of the gradient, symmetric when $L$ is twice continuously differentiable.

> [!warning] Layout conventions differ by a transpose
> There are two incompatible conventions in the literature. Numerator layout (used here and in Parr and Howard) makes $\partial(Ax)/\partial x = A$; denominator layout (common in statistics texts and parts of the Matrix Cookbook) makes it $A^T$, transposing every identity. Combining identities from sources with different conventions produces chain rules that multiply in the wrong order and gradients that are row vectors where a column is expected. Fixing one convention per derivation prevents such errors, and a shape check catches most that remain when the matrices involved are not square.

## Core identities

Each identity in the table can be checked by writing out components; sources are [Parr and Howard](https://explained.ai/matrix-calculus/index.html), [Barnes's matrix differentiation notes](https://atmos.washington.edu/~dennis/MatrixCalculus.pdf), and the [Matrix Cookbook](https://www.math.uwaterloo.ca/~hwolkowi/matrixcookbook.pdf).

| Expression | Derivative | Notes |
|---|---|---|
| $a^T x$ | $\partial/\partial x = a^T$, gradient $a$ | linear form |
| $Ax$ | $\partial/\partial x = A$ | Jacobian of a linear map is the matrix |
| $x^T A x$ | gradient $(A + A^T)\,x$ | $2Ax$ when $A$ symmetric |
| $a^T X b$ | $\partial/\partial X = a b^T$ | rank-one gradient |
| $\mathrm{tr}(AX)$ | $\partial/\partial X = A^T$ | via differentials, below |
| $\log \lvert\det X\rvert$ | $\partial/\partial X = X^{-T}$ | $X$ invertible; Gaussian log-likelihoods |
| $u(x) \odot v(x)$ | $J = \mathrm{diag}(v)\,J_u + \mathrm{diag}(u)\,J_v$ | elementwise product |
| elementwise $\phi(x)$ | $J = \mathrm{diag}(\phi'(x))$ | activations: ReLU, tanh, sigmoid |

The chain rule composes Jacobians by matrix product, outermost first: for $y = f(u(x))$, $\frac{\partial y}{\partial x} = \frac{\partial f}{\partial u} \frac{\partial u}{\partial x}$. Because elementwise activations have diagonal Jacobians, their factor in the chain reduces to an elementwise multiply, and backpropagation code implements it with `*` instead of a matrix product with an explicit diagonal matrix.

For matrix arguments, differentials are shorter than components. If a perturbation $dX$ changes $L$ to first order by

$$
dL = \mathrm{tr}(G^T dX) = \sum_{ij} G_{ij}\, dX_{ij},
$$

then $\partial L/\partial X = G$. Differentials obey the product rule $d(UV) = dU\,V + U\,dV$, and the cyclic property of the trace moves $dX$ to the right end of each term. For $L = \mathrm{tr}(AX)$, $dL = \mathrm{tr}(A\,dX)$, so $G = A^T$. For $L = \log\lvert\det X\rvert$, Jacobi's formula gives $dL = \mathrm{tr}(X^{-1} dX)$, so $G = X^{-T}$.

## Gradients of four common expressions

**Quadratic form.** $L = x^T A x$ has gradient $(A + A^T)x$, obtained by differentiating $\sum_{ij} A_{ij} x_i x_j$ with respect to $x_k$ and collecting the two sums in which $k$ appears as row or column index.

**Least squares.** $L = \lVert Ax - b \rVert^2 = (Ax-b)^T(Ax-b)$. Chain rule with inner function $r = Ax - b$ (Jacobian $A$) and outer $\lVert r \rVert^2$ (gradient $2r$):

$$
\nabla_x L = 2 A^T (Ax - b),
$$

and setting it to zero gives the normal equations of [[math/linear-algebra/orthogonality-projections-least-squares|Orthogonality, Projections, and Least Squares]].

**Affine layer.** For $z = Wx + b$ with upstream gradient $\delta = \partial L/\partial z$:

$$
\frac{\partial L}{\partial W} = \delta\, x^T, \qquad
\frac{\partial L}{\partial x} = W^T \delta, \qquad
\frac{\partial L}{\partial b} = \delta.
$$

Derivation for $W$: $z_i = \sum_j W_{ij} x_j + b_i$, so $\partial z_i / \partial W_{ij} = x_j$ and $\partial L/\partial W_{ij} = \delta_i x_j$, the outer product. In batched code with row-vector samples $X \in \mathbb{R}^{B \times n}$, $Z = XW^T + b$ and upstream gradient $\Delta \in \mathbb{R}^{B \times m}$, the same identities transpose to $\partial L/\partial W = \Delta^T X$ and the bias gradient sums over the batch, which is the version in [[ml/deep-learning/neural-networks-from-scratch|Neural Networks from Scratch]].

**Softmax cross-entropy.** With logits $z$, softmax $s_i = e^{z_i} / \sum_j e^{z_j}$, target distribution $y$ (one-hot for a class label) and loss $L = -\sum_i y_i \log s_i$, the softmax Jacobian is $\partial s/\partial z = \mathrm{diag}(s) - s s^T$. Multiplying by the cross-entropy gradient $\partial L/\partial s = -y/s$ (elementwise) and using $\sum_i y_i = 1$ reduces the product to

$$
\frac{\partial L}{\partial z} = s - y.
$$

For example, $z = (0, \ln 2, 0)$ gives $s = (1/4, 1/2, 1/4)$; with the second class as target, $L = \ln 2$ and $\partial L/\partial z = (1/4, -1/2, 1/4)$. A descent step raises the target logit and lowers the others in proportion to their probability, and its components sum to zero because adding a constant to every logit leaves $s$ unchanged. The same result holds for label-smoothed targets, since only $\sum_i y_i = 1$ was used.

Frameworks fuse the two into one operation; [PyTorch](https://github.com/pytorch/pytorch/blob/main/aten/src/ATen/native/LossNLL.cpp) computes `log_softmax` and then the negative log-likelihood. Evaluating $\log s_i = z_i - \log \sum_j e^{z_j}$ with the largest logit subtracted first avoids overflow in $e^{z_j}$ and $\log 0$ when a probability underflows, and the backward pass is the subtraction $s - y$.

## JVPs, VJPs, and why backprop runs backward

Automatic differentiation does not materialize Jacobians. It computes Jacobian products ([Baydin et al. 2018](https://arxiv.org/abs/1502.05767)):

- Forward mode computes $Jv$, a Jacobian-vector product, by propagating one input direction through the chain. Each input direction costs one forward pass, so a full gradient requires $n$ passes.
- Reverse mode computes $v^T J$, a vector-Jacobian product, by propagating one output sensitivity backward through the chain. Each output costs one backward pass.

Training minimizes a scalar loss, $m = 1$, so reverse mode obtains the entire gradient with respect to millions of parameters in a single backward pass, at a small constant multiple of the cost of evaluating the loss, while forward mode would require one pass per parameter. This asymmetry is the reason backpropagation uses reverse-mode AD. Reverse mode stores the intermediate values of the forward pass for the backward pass, so activation memory grows with depth and batch size. The affine-layer identities are the VJP rules for that layer: given $\delta$, they produce $W^T\delta$ for the input and $\delta x^T$ for the weights.

## Verification

The following script checks the quadratic-form, least-squares, affine, softmax cross-entropy, trace and log-determinant gradients against PyTorch autograd. The two matrix checks use a nonsymmetric $X$, so a missing transpose would fail.

```python
import torch

torch.manual_seed(0)
n, m = 5, 4
A = torch.randn(n, n)
x = torch.randn(n, requires_grad=True)

(x @ A @ x).backward()
assert torch.allclose(x.grad, (A + A.T) @ x)          # quadratic form

M = torch.randn(m, n)
b = torch.randn(m)
x.grad = None
((M @ x - b) @ (M @ x - b)).backward()
assert torch.allclose(x.grad, 2 * M.T @ (M @ x - b))  # least squares

W = torch.randn(m, n, requires_grad=True)
xd = torch.randn(n)
delta = torch.randn(m)
(W @ xd @ delta).backward()                            # L = delta^T (W x)
assert torch.allclose(W.grad, torch.outer(delta, xd))  # affine: delta x^T

z = torch.randn(n, requires_grad=True)
y = torch.zeros(n); y[2] = 1.0
torch.nn.functional.cross_entropy(z, torch.tensor(2)).backward()
assert torch.allclose(z.grad, torch.softmax(z.detach(), 0) - y)  # s - y

X = (torch.randn(n, n) + n * torch.eye(n)).requires_grad_()  # nonsymmetric, invertible
torch.trace(A @ X).backward()
assert torch.allclose(X.grad, A.T)                     # tr(AX) -> A^T

X.grad = None
torch.linalg.slogdet(X).logabsdet.backward()
assert torch.allclose(X.grad, torch.linalg.inv(X.detach()).T, atol=1e-5)  # X^{-T}
print("all identities verified")
```

## Sources

- [Parr and Howard, The Matrix Calculus You Need For Deep Learning](https://explained.ai/matrix-calculus/index.html) ([arXiv:1802.01528](https://arxiv.org/abs/1802.01528))
- [Barnes, Matrix Differentiation](https://atmos.washington.edu/~dennis/MatrixCalculus.pdf) (University of Minnesota)
- [Petersen and Pedersen, The Matrix Cookbook](https://www.math.uwaterloo.ca/~hwolkowi/matrixcookbook.pdf)
- [Baydin et al. (2018), Automatic Differentiation in Machine Learning: a Survey](https://arxiv.org/abs/1502.05767)

## Related notes

- [[math/linear-algebra/orthogonality-projections-least-squares|Orthogonality, Projections, and Least Squares]]
- [[ml/deep-learning/neural-networks-from-scratch|Neural Networks from Scratch]]
- [[ml/deep-learning/decoder-only-transformers|Decoder-Only Transformers]]
- [[math/linear-algebra/cheatsheet|Matrix Theory]]
