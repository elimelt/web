"""An inverted file in a few lines of NumPy, checked against a full scan."""
import numpy as np


def build(vectors, n_lists, rounds=10, seed=0):
    """Spherical k-means: unit centroids, each vector filed under
    the centroid with the largest inner product (faiss's default)."""
    rng = np.random.default_rng(seed)
    pick = rng.choice(len(vectors), n_lists, replace=False)
    unit = lambda c: c / np.linalg.norm(c, axis=1, keepdims=True)
    centroids = unit(vectors[pick])
    for _ in range(rounds):
        home = (vectors @ centroids.T).argmax(1)
        for l in range(n_lists):
            if (home == l).any():
                centroids[l] = vectors[home == l].sum(0)
        centroids = unit(centroids)
    home = (vectors @ centroids.T).argmax(1)
    lists = [np.flatnonzero(home == l) for l in range(n_lists)]
    return centroids, lists


def search(reader, k, open_lists):
    # score 100 centroids, keep the best few lists
    near = np.argsort(-(centroids @ reader))[:open_lists]
    ids = np.concatenate([lists[l] for l in near])
    # score every book in those lists exactly
    scores = vectors[ids] @ reader
    return ids[np.argsort(-scores)[:k]]


if __name__ == "__main__":
    rng = np.random.default_rng(1)
    vectors = rng.normal(size=(3000, 16)) * rng.gamma(2, size=(3000, 1))
    centroids, lists = build(vectors, 40)
    assert sorted(np.concatenate(lists)) == list(range(3000))
    for q in rng.normal(size=(50, 16)):
        full = np.argsort(-(vectors @ q))[:20]
        assert (search(q, 20, 40) == full).all()
        few = search(q, 20, 5)
        inside = np.concatenate([lists[l] for l in np.argsort(-(centroids @ q))[:5]])
        # an exact result is found exactly when its list was opened
        assert set(few) & set(full) == set(inside) & set(full)
    print("ok")
