---
title: Word Embeddings and Distributional Semantics
category: Natural Language Processing
tags:
  - word embeddings
  - distributional semantics
  - word2vec
  - glove
  - representation learning
date: 2026-08-01
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: draft
description: Dense lexical representations from the distributional hypothesis through word2vec and GloVe, the reasons their geometry encodes word relations, the cases in which distributional similarity departs from semantic similarity, and their relation to transformer token embeddings, with a toy skip-gram implementation and its measured output.
sources:
  - title: Mikolov et al. (2013), Efficient Estimation of Word Representations in Vector Space
    url: https://arxiv.org/abs/1301.3781
    type: paper
  - title: Mikolov et al. (2013), Distributed Representations of Words and Phrases and their Compositionality
    url: https://arxiv.org/abs/1310.4546
    type: paper
  - title: Pennington et al. (2014), GloVe - Global Vectors for Word Representation
    url: https://aclanthology.org/D14-1162.pdf
    type: paper
  - title: Bengio et al. (2003), A Neural Probabilistic Language Model
    url: https://www.jmlr.org/papers/volume3/bengio03a/bengio03a.pdf
    type: paper
  - title: Levy and Goldberg (2014), Neural Word Embedding as Implicit Matrix Factorization
    url: https://proceedings.neurips.cc/paper/2014/hash/b78666971ceae55a8e87efb7cbfd9ad4-Abstract.html
    type: paper
  - title: Arora et al. (2018), Linear Algebraic Structure of Word Senses, with Applications to Polysemy
    url: https://aclanthology.org/Q18-1034/
    type: paper
  - title: Nissim et al. (2020), Fair Is Better than Sensational - Man Is to Doctor as Woman Is to Doctor
    url: https://aclanthology.org/2020.cl-2.7
    type: paper
---

Word embeddings are dense, low-dimensional real-valued vectors that represent the words of a vocabulary and are learned so that words occurring in similar contexts have nearby vectors. Static embeddings assign one vector to each word type, and they are trained either by predicting context words (word2vec) or by fitting global co-occurrence statistics (GloVe).

They occupy the position between sparse count representations such as [[ml/nlp/ppmi|PPMI]] and [[ml/nlp/reading/information-retrieval|tf-idf]], whose vectors are as long as the vocabulary, and the learned embedding matrices inside [[ml/deep-learning/decoder-only-transformers|decoder-only transformers]], whose attention layers make each token's representation depend on its context.

## The distributional hypothesis

The distributional hypothesis states that words occurring in similar contexts tend to have similar meanings. The idea predates neural networks by decades. Harris (1954) argued that "difference of meaning correlates with difference of distribution," and Firth (1957) summarized it as "you shall know a word by the company it keeps." Operationally, each word is represented by statistics of the contexts in which it appears, and words with similar meanings receive similar representations because they occur in similar contexts.

Sparse methods implement this directly. A co-occurrence matrix (optionally reweighted, as in [[ml/nlp/ppmi|PPMI]]) gives each word a vector as long as the vocabulary. These vectors are adequate for retrieval tasks but have two structural limitations. Their dimensionality equals the vocabulary size, and statistics are not shared between related contexts. A count model that observes "the cat sat" acquires no information about "the dog sat", since the two sets of counts occupy different columns.

[Bengio et al. (2003)](https://www.jmlr.org/papers/volume3/bengio03a/bengio03a.pdf) identified this as the curse of dimensionality for n-gram language models and proposed learning a shared real-valued vector for each word (30 to 100 dimensions in their experiments) jointly with a neural next-word predictor. A single observed sentence then raises the probability of the exponentially many similar sentences obtained by substituting semantically close words. Their model reached test perplexity 24% below the best n-gram baseline on the Brown corpus and 8% below a modified Kneser-Ney 5-gram on AP News, where training took over three weeks on 40 CPUs. Later work retained from it the use of embeddings as the first layer of a network trained on a prediction task, more than the language model itself.

## word2vec: prediction as the training signal

[Mikolov et al. (2013)](https://arxiv.org/abs/1301.3781) reduced Bengio's model to the embeddings and a log-linear predictor with no hidden layer, which made training on billions of tokens feasible. The paper proposed two architectures:

- **CBOW** averages the context vectors and predicts the center word.
- **Skip-gram** uses the center word to predict each context word within a window of radius $c$, maximizing

$$
\frac{1}{T}\sum_{t=1}^{T} \sum_{\substack{-c \le j \le c \\ j \ne 0}} \log p(w_{t+j} \mid w_t).
$$

On the same 783M-word training set, skip-gram reached much higher accuracy on semantic analogies (50.0% against 15.5% for CBOW) while CBOW trained in a third of the time ([Mikolov et al. 2013](https://arxiv.org/abs/1301.3781), Table 5). Each word $w$ has an input vector $v_w$ and an output vector $v'_w$. The exact softmax $p(w_O \mid w_I) = \exp(v'^{\top}_{w_O} v_{w_I}) / \sum_w \exp(v'^{\top}_w v_{w_I})$ requires $O(|V|)$ operations per update, so the first paper used a hierarchical softmax over a Huffman tree of the vocabulary, which costs $O(\log |V|)$; the authors report training on 1.6B words in under a day.

[The follow-up paper](https://arxiv.org/abs/1310.4546) introduced **negative sampling** as a simpler alternative to the hierarchical softmax. It converts the multiclass prediction into binary discriminations between one observed (word, context) pair and $k$ sampled noise pairs:

$$
\log \sigma(v'^{\top}_{w_O} v_{w_I}) + \sum_{i=1}^{k} \mathbb{E}_{w_i \sim P_n(w)} \left[ \log \sigma(-v'^{\top}_{w_i} v_{w_I}) \right],
$$

with noise distribution $P_n(w) \propto U(w)^{3/4}$ (the 3/4 power flattens the unigram distribution so that rare words are sampled more often) and $k$ = 5-20 for small corpora, 2-5 at billion-word scale. The same paper subsamples frequent words: each token of word $w$ is discarded with probability $1 - \sqrt{t/f(w)}$, where $f(w)$ is the relative frequency of $w$ and $t \approx 10^{-5}$. A word such as "the", with $f \approx 0.05$, loses $1 - \sqrt{2 \times 10^{-4}} \approx 98.6\%$ of its tokens, while words with $f \le t$ are never discarded. Frequent words co-occur with nearly every word and carry little information about any one of them, and subsampling also improved the vectors of rarer words. With these changes the authors report that a single machine can train on more than 100 billion words in a day.

In the resulting space, the vector nearest to $\text{vec}(\text{king}) - \text{vec}(\text{man}) + \text{vec}(\text{woman})$ is $\text{vec}(\text{queen})$. On the paper's semantic/syntactic analogy test set, 300-dimensional skip-gram reached 49-54% total accuracy and a 1000-dimensional model trained on 6B words reached 65.6%. Previously published embeddings scored at most 25%; the authors' own feedforward language model reached 50.8%, but after 14 days on 180 CPU cores ([Mikolov et al. 2013](https://arxiv.org/abs/1301.3781), Tables 4-6). Relations such as capital-country and adjective-adverb correspond approximately to parallel offsets in the space, so that these relations are represented by linear structure.

## GloVe: regression on global counts

[Pennington et al. (2014)](https://aclanthology.org/D14-1162.pdf) observed that *ratios* of co-occurrence probabilities discriminate meaning more clearly than the probabilities themselves. In their corpus (their Table 1), for the pair ice/steam, the probe word "solid" has $P(\text{solid}\mid\text{ice})/P(\text{solid}\mid\text{steam}) = 8.9$ and "gas" has ratio $0.085$, while "water" and "fashion" (related to both or to neither) have ratios near 1. The ratio isolates the axis that separates the pair; raw probabilities are dominated by overall word frequency.

GloVe incorporates this observation by fitting log co-occurrence counts with a weighted least-squares objective over the global count matrix $X$:

$$
J = \sum_{i,j=1}^{|V|} f(X_{ij}) \left( w_i^\top \tilde{w}_j + b_i + \tilde{b}_j - \log X_{ij} \right)^2,
$$

$$
f(x) = \begin{cases} (x/x_{\max})^{\alpha} & x < x_{\max} \\ 1 & \text{otherwise} \end{cases}
$$

with $x_{\max} = 100$, $\alpha = 3/4$. The weighting caps the contribution of the many frequent pairs and reduces the weight of noisy, rarely observed pairs, and zero counts contribute nothing, so the sum runs over observed pairs. Because differences of the fitted quantities are log-ratios, the ratio structure is expressed as vector arithmetic by construction.

Skip-gram streams over context windows, while GloVe builds the counts once and then fits them. [Levy and Goldberg (2014)](https://proceedings.neurips.cc/paper/2014/hash/b78666971ceae55a8e87efb7cbfd9ad4-Abstract.html) made the connection exact: if the dimension is large enough for every (word, context) pair to be fit independently, the optimum of the negative-sampling objective has $v'^{\top}_c v_w = \operatorname{PMI}(w, c) - \log k$, so skip-gram with negative sampling implicitly factorizes a [[ml/nlp/ppmi|PMI]] matrix shifted by $\log k$, and both methods fit a log transform of the same co-occurrence counts. On the analogy task with 300 dimensions and 6B tokens, GloVe reported 71.7% total accuracy against 69.1% for skip-gram and 65.7% for CBOW trained by the authors on the same corpus (their Table 2).

## Limits of the embedding geometry

Nearest neighbors in these spaces reflect distributional similarity, which differs from semantic similarity in the following ways.

- **Antonyms cluster together.** "cheap" and "expensive" occur in nearly identical contexts, so their vectors are close. Cosine similarity alone does not separate synonyms from antonyms.
- **One vector per type.** A polysemous word receives approximately a weighted sum of vectors for its senses, with weights proportional to how often each sense occurs ([Arora et al. 2018](https://aclanthology.org/Q18-1034/)). The vector for "bank" therefore lies between the finance and river senses, nearer whichever dominates the corpus. Contextual models were designed to remove this limitation.
- **Hubness.** In high dimensions some vectors become nearest neighbors of a disproportionate number of words, degrading k-NN retrieval; cross-lingual embedding work introduced corrections such as CSLS ([Conneau et al. 2018](https://arxiv.org/abs/1710.04087)) for this reason.
- **Analogy arithmetic is fragile.** The analogy evaluation excludes the three input words from the candidate set. Without that exclusion the nearest vector to king - man + woman is king itself, and accuracy on the Google analogy set falls from 74% to 21% ([Nissim et al. 2020](https://aclanthology.org/2020.cl-2.7)).

## Toy skip-gram with negative sampling

The following minimal implementation trains on a synthetic corpus with two topic clusters. Words co-occur only within a topic, so the embedding is expected to recover the cluster structure. For brevity it draws negatives uniformly instead of from $U(w)^{3/4}$ and does not subsample; with an eight-word vocabulary of equally frequent words, neither changes much.

```python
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
```

The output (Python 3.13, NumPy 2.5, deterministic given the seed) is `within-topic cosine: 0.990, cross-topic: 0.132`. Words that share contexts have nearly identical directions, and the two topics remain separated. The within-topic similarity is near 1 because words of one topic here have identical context distributions; in a real corpus, neighbors share only part of their contexts and their cosine similarities are correspondingly lower.

## Relation to transformer embeddings

The input layer of a transformer is also a learned embedding matrix $E \in \mathbb{R}^{|V| \times d}$, defined over [[ml/nlp/reading/tokenization|subword tokens]] instead of words and trained end-to-end on next-token prediction. Predicting a token from the tokens before it is closer to CBOW than to skip-gram, with the full causal context in place of a symmetric window and the transformer stack in place of the averaged context vector. The two differ in the computation above the lookup. A static embedding model performs none, so every occurrence of a type shares one vector, while the attention layers of a transformer produce token representations conditioned on the sentence, which resolves polysemy. Static embeddings remain in use where their lower computational cost matters, in initialization for low-resource settings, lightweight similarity and retrieval, and interpretability studies.

## Sources

- [Mikolov et al. (2013), Efficient Estimation of Word Representations in Vector Space](https://arxiv.org/abs/1301.3781)
- [Mikolov et al. (2013), Distributed Representations of Words and Phrases and their Compositionality](https://arxiv.org/abs/1310.4546)
- [Pennington et al. (2014), GloVe: Global Vectors for Word Representation](https://aclanthology.org/D14-1162.pdf)
- [Bengio et al. (2003), A Neural Probabilistic Language Model](https://www.jmlr.org/papers/volume3/bengio03a/bengio03a.pdf)
- [Levy and Goldberg (2014), Neural Word Embedding as Implicit Matrix Factorization](https://proceedings.neurips.cc/paper/2014/hash/b78666971ceae55a8e87efb7cbfd9ad4-Abstract.html)
- [Arora et al. (2018), Linear Algebraic Structure of Word Senses, with Applications to Polysemy](https://aclanthology.org/Q18-1034/)
- [Conneau et al. (2018), Word Translation Without Parallel Data](https://arxiv.org/abs/1710.04087)
- [Nissim et al. (2020), Fair Is Better than Sensational: Man Is to Doctor as Woman Is to Doctor](https://aclanthology.org/2020.cl-2.7)

## Related notes

- [[ml/nlp/ppmi|PPMI]]
- [[ml/nlp/reading/tokenization|Tokenization, Segmentation, and Edit Distance]]
- [[ml/nlp/reading/information-retrieval|Indexing and Information Retrieval]]
- [[ml/nlp/reading/neural-networks|Feedforward Neural Networks]]
- [[ml/deep-learning/decoder-only-transformers|Decoder-Only Transformers]]
