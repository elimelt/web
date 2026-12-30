"""Score every book for a reader. The page prints lines of this file."""
import numpy as np
import scipy.sparse as sp


def score(history, similar, half_life=np.inf):
    # history: the books this reader liked, oldest first
    age = np.arange(len(history))[::-1]
    weight = 0.5 ** (age / half_life)
    return weight @ similar[history]


def alike(likes, trust):
    # likes: a row per reader, a column per book, 0 or 1
    # trust: how much each reader's word counts
    both = (likes.T @ sp.diags(trust) @ likes).toarray()
    np.fill_diagonal(both, 0)
    fans = np.maximum(likes.sum(0), 1)
    return both / np.sqrt(np.outer(fans, fans))


def nearest(similar, k=100):
    # let each book speak only for the k most like it
    least = -np.partition(-similar, k - 1, axis=1)[:, k - 1]
    return np.where(similar >= least[:, None], similar, 0)
