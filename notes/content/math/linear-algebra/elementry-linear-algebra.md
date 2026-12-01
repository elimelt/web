---
title: Glossary of Linear Algebra Concepts
aliases:
  - linear-algebra/elementry-linear-algebra
category: Mathematics
tags:
  - gaussian-elimination
  - linear-transformations
  - matrix-multiplication
  - span
  - linear-independence
date: 2024-12-08
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Systems of linear equations, Gaussian elimination with a worked example, existence and uniqueness of solutions, rank, span, linear transformations and matrix multiplication.
sources:
  - https://ocw.mit.edu/courses/18-06-linear-algebra-spring-2010/
  - https://textbooks.math.gatech.edu/ila/
---

Elementary linear algebra begins with systems of linear equations $Ax = b$, the row operations that solve them, and the vector-space concepts that the solution procedure exposes: span, linear independence, linear transformations and matrix multiplication.

The algorithms are treated briefly, and the emphasis is on the consequences of row reduction that recur in later material. The broader [[math/linear-algebra/cheatsheet|Matrix Theory reference]] and its practical [[math/linear-algebra/python-cheatsheet|NumPy companion]] complement these definitions.

## Systems of Equations

Systems of linear equations are fundamental to linear algebra. The two primary introductory courses at the University of Washington, Math 208 and, to a lesser extent, Applied Math 352, spend a significant amount of time on methods for *solving* systems of equations.

### Notation

$$
\begin{aligned}
a_{11}x_1 + a_{12}x_2 + \cdots + a_{1n}x_n &= b_1 \\
a_{21}x_1 + a_{22}x_2 + \cdots + a_{2n}x_n &= b_2 \\
&\vdots \\
a_{m1}x_1 + a_{m2}x_2 + \cdots + a_{mn}x_n &= b_m
\end{aligned}
$$

The same system is written in matrix form as $Ax = b$, where $A$ is the $m \times n$ coefficient matrix.

$$
\begin{aligned}
\begin{bmatrix}
a_{11} & a_{12} & \cdots & a_{1n} \\
a_{21} & a_{22} & \cdots & a_{2n} \\
\vdots & \vdots & \ddots & \vdots \\
a_{m1} & a_{m2} & \cdots & a_{mn}
\end{bmatrix}
\begin{bmatrix}
x_1 \\
x_2 \\
\vdots \\
x_n
\end{bmatrix}
&=
\begin{bmatrix}
b_1 \\
b_2 \\
\vdots \\
b_m
\end{bmatrix}
\end{aligned}
$$

### Gaussian Elimination

Gaussian elimination applies the following **elementary row operations** to the augmented matrix $\lbrack  A|b  \rbrack$:

- Swap two rows
- Multiply a row by a nonzero scalar
- Add a multiple of one row to another

Each operation is applied to $b$ as well, so the system stays equivalent. The algorithm reduces the matrix to **row echelon form**: zero rows are at the bottom, the first nonzero entry of each row (its **pivot**) sits strictly to the right of the pivot of the row above, and every entry below a pivot is zero. In **reduced row echelon form**, each pivot is also 1 and is the only nonzero entry in its column. Every matrix is row equivalent to exactly one matrix in reduced row echelon form ([Margalit and Rabinoff, *Interactive Linear Algebra*](https://textbooks.math.gatech.edu/ila/row-reduction.html)). From row echelon form the system is solved by back substitution; from reduced row echelon form the solution can be read directly.

For example, the system

$$
\begin{aligned}
x_1 + 2x_2 - x_3 &= 3 \\
2x_1 + 4x_2 + x_3 &= 9 \\
x_1 + 2x_2 + 2x_3 &= 6
\end{aligned}
$$

reduces as follows.

$$
\begin{aligned}
&\left[\begin{array}{ccc|c} 1 & 2 & -1 & 3 \\ 2 & 4 & 1 & 9 \\ 1 & 2 & 2 & 6 \end{array}\right] \\
\xrightarrow{\substack{R_2 - 2R_1 \\ R_3 - R_1}}\ &\left[\begin{array}{ccc|c} 1 & 2 & -1 & 3 \\ 0 & 0 & 3 & 3 \\ 0 & 0 & 3 & 3 \end{array}\right] \\
\xrightarrow{\substack{R_3 - R_2,\ R_2 / 3 \\ R_1 + R_2}}\ &\left[\begin{array}{ccc|c} 1 & 2 & 0 & 4 \\ 0 & 0 & 1 & 1 \\ 0 & 0 & 0 & 0 \end{array}\right]
\end{aligned}
$$

The pivots are in columns 1 and 3, so $x_1$ and $x_3$ are determined and $x_2 = t$ is free. Reading off the rows gives $x_1 = 4 - 2t$ and $x_3 = 1$, so the solution set is the line

$$
x = \begin{bmatrix} 4 \\ 0 \\ 1 \end{bmatrix} + t \begin{bmatrix} -2 \\ 1 \\ 0 \end{bmatrix}, \quad t \in \mathbb{R}.
$$

The zero row records that the third equation is the second minus the first. Had the right-hand side of the third equation been 7, the last row would have been $[\,0\ 0\ 0 \mid 1\,]$, which reads $0 = 1$, and the system would have no solution.

### Takeaways

#### Row Operations

- **Row operations** are reversible and preserve the solution set. Each operation is left multiplication by an invertible **elementary matrix**, so row reduction computes $EA = R$ with $E$ invertible. Every invertible matrix is a product of elementary matrices, so they generate the **general linear group**.
- Pivot columns correspond to determined variables and non-pivot columns to free ones. The number of pivots is the **rank** of $A$, and each free variable contributes one direction to the solution set of $Ax = 0$, which gives the [rank theorem](https://textbooks.math.gatech.edu/ila/rank-thm.html) $\operatorname{rank}(A) + \dim \ker(A) = n$. In the example, $2 + 1 = 3$.
- The system is **consistent** (has a solution) if and only if the last column of the reduced augmented matrix is not a pivot column, that is, no row reads $0 = c$ with $c \neq 0$. A consistent system has a unique solution when every column of $A$ is a pivot column and infinitely many otherwise, so a linear system has zero, one or infinitely many solutions.
- Every solution of a consistent system is a particular solution plus a solution of $Ax = 0$, as with $(4, 0, 1)$ and $t(-2, 1, 0)$ in the example.
- A zero row in the reduced form of $A$ means the rows of $A$ are **linearly dependent**; the corresponding entry of $b$ decides whether that equation is redundant or contradictory.

#### Span

The span of a set of vectors is the set of all possible linear combinations of those vectors. It is always a **subspace** of the ambient vector space, meaning it contains the zero vector and is closed under addition and scalar multiplication. For a matrix whose columns are those vectors, the span is exactly the **column space** of the matrix, and $Ax = b$ is consistent exactly when $b$ lies in the column space of $A$. When $b$ is not in the column space, [[math/linear-algebra/orthogonality-projections-least-squares|least squares]] finds the closest point of the column space instead.

$$
\begin{aligned}
\text{span}\left\{ \begin{bmatrix} 1 \\ 0 \end{bmatrix}, \begin{bmatrix} 0 \\ 1 \end{bmatrix} \right\} &= \mathbb{R}^2 \\
\text{span}\left\{ \begin{bmatrix} 1 \\ 0 \end{bmatrix}, \begin{bmatrix} 0 \\ 1 \end{bmatrix}, \begin{bmatrix} 1 \\ 1 \end{bmatrix} \right\} &= \mathbb{R}^2
\end{aligned}
$$

Adding $(1, 1)$ to the first set leaves its span unchanged, because $(1, 1)$ is already a linear combination of the other two vectors.

A set of exactly $n$ vectors in $\mathbb{R}^n$ spans $\mathbb{R}^n$ if and only if it is linearly independent, and in that case it is a **basis** for $\mathbb{R}^n$. Both conditions say that the $n \times n$ matrix with those columns has a pivot in every row and every column ([basis theorem](https://textbooks.math.gatech.edu/ila/dimension.html)). The same pivot counting shows that fewer than $n$ vectors cannot span $\mathbb{R}^n$ and more than $n$ vectors in $\mathbb{R}^n$ must be linearly dependent, as the three vectors in the second example are.

#### Linear Transformations

For a function to be linear, it must satisfy two properties:

- **Additivity**: $f(x + y) = f(x) + f(y)$
- **Homogeneity**: $f(cx) = cf(x)$

A linear transformation is a function $T: \mathbb{R}^n \to \mathbb{R}^m$ that satisfies these properties. The **kernel** of a linear transformation is the set of vectors that are mapped to the zero vector, the solutions of $T(x) = 0$, or $Ax = 0$ for a matrix $A$ that represents the transformation. The kernel is a subspace of the domain. The **range** of a linear transformation is the set of all possible outputs, and is a subspace of the codomain. For example, projection onto the $x$-axis has the kernel and range below, and their dimensions $1 + 1 = 2$ agree with the rank theorem.

$$
\begin{aligned}
T: \mathbb{R}^2 &\to \mathbb{R}^2 \\
T\left( \begin{bmatrix} x \\ y \end{bmatrix} \right) &= \begin{bmatrix} x \\ 0 \end{bmatrix}
\end{aligned}
$$

$$
\begin{aligned}
\text{ker}(T) &= \text{span}\left\{ \begin{bmatrix} 0 \\ 1 \end{bmatrix} \right\} \\
\text{range}(T) &= \text{span}\left\{ \begin{bmatrix} 1 \\ 0 \end{bmatrix} \right\}
\end{aligned}
$$

#### Matrix-Vector Multiplication

$$
\begin{aligned}
A\begin{bmatrix} x \\ y \end{bmatrix} &= x\begin{bmatrix} a_{11} \\ a_{21} \end{bmatrix} + y\begin{bmatrix} a_{12} \\ a_{22} \end{bmatrix} \\
&= \begin{bmatrix} a_{11}x + a_{12}y \\ a_{21}x + a_{22}y \end{bmatrix}
\end{aligned}
$$

The product $Ax$ is a linear combination of the columns of $A$ with weights taken from $x$, so $x \mapsto Ax$ is a linear transformation. Conversely, every linear $T: \mathbb{R}^n \to \mathbb{R}^m$ is of this form, with $A = \begin{bmatrix} T(e_1) & \cdots & T(e_n) \end{bmatrix}$ whose columns are the images of the standard basis vectors. Geometrically, the matrix moves the basis vectors, and with them the unit square, to its columns. The kernel of the transformation is the null space of the matrix, and the range is the column space.

#### Matrix-Matrix Multiplication

$$
\begin{aligned}
AB &= A\begin{bmatrix} b_1 & b_2 & \cdots & b_n \end{bmatrix} \\
&= \begin{bmatrix} Ab_1 & Ab_2 & \cdots & Ab_n \end{bmatrix}
\end{aligned}
$$

The columns of $AB$ are the images of the columns of $B$ under $A$, so $(AB)x = A(Bx)$: $AB$ represents the composition that applies $B$ first and then $A$. The column space of $AB$ sits inside the column space of $A$, and the null space of $AB$ contains the null space of $B$.

```python
import numpy as np

## inefficient
def multiply_bad(A, B):
    C = np.zeros((A.shape[0], B.shape[1]))
    for i in range(A.shape[0]):
        for j in range(B.shape[1]):
            for k in range(A.shape[1]):
                C[i, j] += A[i, k] * B[k, j]
    return C

## efficient
def multiply_good(A, B):
    return np.dot(A, B)

M, N = 200, 200
A = np.random.rand(M, N)
B = np.random.rand(N, M)

## in IPython/Jupyter:
## %timeit multiply_bad(A, B)
## %timeit multiply_good(A, B)
```

The schoolbook algorithm performs $n^3$ multiply-adds for two $n \times n$ matrices. In a Python triple loop each scalar operation also carries interpreter overhead, while NumPy dispatches `np.dot` on float arrays to an optimized BLAS routine (`dgemm`) that runs the same $O(n^3)$ algorithm with vectorized instructions, cache blocking and multiple threads. For $n = 200$ on a shared cloud VM, the loop took a median of 2.0 s (range 1.99 to 2.10 s over five runs) and `np.dot` took 0.24 ms, a ratio of about 8,600. At $n = 1000$ the loop would take about 125 times longer. Practical code therefore calls such a library instead of implementing matrix multiplication directly.

> [!note]- Measurement setup
> Shared 4-vCPU cloud VM (Intel Xeon, Granite Rapids, 15 GB, Linux 6.18), not the author's machine, pinned to 2 cores with `taskset -c 2,3` and `OPENBLAS_NUM_THREADS=2`. Python 3.13, NumPy 2.5.3 with OpenBLAS 0.3.34. Both functions above on the same random $200 \times 200$ inputs, results checked equal with `np.allclose`; five timed runs of the loop, five runs of 200 `np.dot` calls each, medians reported.

## Related notes

- [[math/linear-algebra/cheatsheet|Matrix Theory reference]]
- [[math/linear-algebra/python-cheatsheet|Python Linear Algebra Cheatsheet]]
- [[math/linear-algebra/orthogonality-projections-least-squares|Orthogonality, Projections, and Least Squares]]
