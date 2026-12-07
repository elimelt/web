import numpy as np

rng = np.random.default_rng(0)
animals = ["cat", "dog", "horse", "cow"]
tech = ["cpu", "gpu", "ram", "disk"]
vocab = animals + tech
idx = {w: i for i, w in enumerate(vocab)}

corpus = []
for _ in range(2000):                       # sentences stay within one topic
    topic = animals if rng.random() < 0.5 else tech
    corpus.append([idx[w] for w in rng.choice(topic, size=5)])

V, d, k, lr = len(vocab), 8, 3, 0.05
W_in = rng.normal(0, 0.1, (V, d))           # center-word vectors
W_out = rng.normal(0, 0.1, (V, d))          # context-word vectors
sigmoid = lambda x: 1 / (1 + np.exp(-x))

for epoch in range(5):
    for sent in corpus:
        for t, center in enumerate(sent):
            for ctx in sent[max(0, t-2):t] + sent[t+1:t+3]:
                negs = rng.integers(0, V, size=k)
                for target, label in [(ctx, 1.0)] + [(n, 0.0) for n in negs]:
                    v, u = W_in[center].copy(), W_out[target].copy()
                    g = sigmoid(v @ u) - label   # d loss / d score
                    W_out[target] -= lr * g * v  # symmetric updates from
                    W_in[center] -= lr * g * u   # pre-update copies

sims = W_in @ W_in.T / (np.linalg.norm(W_in, axis=1)[:, None] * np.linalg.norm(W_in, axis=1))
same = np.mean([sims[idx[a], idx[b]] for a in animals for b in animals if a != b])
cross = np.mean([sims[idx[a], idx[b]] for a in animals for b in tech])
print(f"within-topic cosine: {same:.3f}, cross-topic: {cross:.3f}")
