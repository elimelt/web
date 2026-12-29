import numpy as np

rng = np.random.default_rng(0)
vocab = "cat dog horse cow cpu gpu ram disk".split()
V, d, k = len(vocab), 8, 3

# Sentences of five words about animals or computers.
# One word in ten strays in from the other topic.
topic = rng.integers(0, 2, (40000, 1))
stray = rng.random((40000, 5)) < 0.1
text = 4 * (topic ^ stray) + rng.integers(0, 4, (40000, 5))
pairs = np.concatenate([  # words at most two apart
    text[:, [a, b]] for a in range(5) for b in range(5)
    if 0 < abs(a - b) <= 2])

# Count.
met = np.zeros((V, V))
np.add.at(met, tuple(pairs.T), 1)
chance = met.sum(1)[:, None] * met.sum(0) / met.sum()
pmi = np.log(met / chance)

# Train, on 100 pairs at a time.
W = rng.normal(0, 0.1, (V, d))  # the word vectors
C = rng.normal(0, 0.1, (V, d))  # one more per neighbour
for rate in np.linspace(0.05, 0, 20000):
    w, c = pairs[rng.integers(0, len(pairs), 100)].T
    fakes = rng.integers(0, V, (k, 100))
    for u, real in [(c, 1)] + [(f, 0) for f in fakes]:
        p = 1 / (1 + np.exp(-(W[w] * C[u]).sum(1)))
        step = rate * (real - p)[:, None]
        dW, dC = step * C[u], step * W[w]
        np.add.at(W, w, dW)
        np.add.at(C, u, dC)

print("          counted  trained")
for b in 1, 2, 4, 5:
    print(f"cat {vocab[b]:5} {pmi[0, b] - np.log(k):7.2f}"
          f"  {W[0] @ C[b]:7.2f}")
gap = abs(W @ C.T - (pmi - np.log(k)))
print(f"gap: {gap.mean():.2f} mean, {gap.max():.2f} most")
