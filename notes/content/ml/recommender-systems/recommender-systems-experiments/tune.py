"""One tuning rule for every model.  python3 tune.py ratings.csv stars|vectors|cosine|ease [liked]

Each setting has a ladder of values. From a first guess, move any one setting one rung up or down for as long as
that helps on data that the final test never sees. Writes results/tune-<model>[-liked].json with all that was tried.
For the vectors a 1 counts as much as a 0. The file also holds tries at 2 and up to 512 numbers, which came out level;
beyond that they take too long to fit.
"""
import json, os, sys
import numpy as np, torch
from common import *

torch.set_num_threads(2)
LADDERS = dict(
    stars=([20, 50, 100, 200], [.02, .05, .1, .2]),                               # numbers, penalty per rating
    vectors=([32, 64, 128, 256, 512, 1024, 2048, 4096, 8192, 10000], [1, 2, 5, 10, 20, 50, 100], [1]),  # numbers, penalty, weight of a 1
    cosine=([1, 2, 3, 5, 10, 20, 50, 100, 200],),                                 # neighbours of each book
    ease=([10, 20, 50, 100, 200, 400, 800],))                                     # penalty
START = dict(stars=[100, .1], vectors=[128, 20, 1], cosine=[20], ease=[100])
model, liked = sys.argv[2], "liked" in sys.argv
path = f"results/tune-{model}{'-liked' if liked else ''}.json"
tried = {tuple(a): b for a, b in json.load(open(path))["tried"]} if os.path.exists(path) else {}


def save(best=None, end=None):
    json.dump(dict(best=best, at_the_end_of_a_ladder=end, tried=[[list(a), b] for a, b in tried.items()]), open(path, "w"))


def note(f):
    def g(*a):
        if a not in tried:
            tried[a] = round(f(*a), 5)
            print(model, a, tried[a], flush=True)
            save()
        return -tried[a] if model == "stars" else tried[a]
    return g


u, i, r = load(sys.argv[1])
if model == "stars":
    part = np.random.default_rng(0).random(len(r))       # < .1 test, < .2 validation
    tr, va = part >= .2, (part >= .1) & (part < .2)

    @note
    def score(k, lam):
        return rmse(predict(star_model(u[tr], i[tr], r[tr], k, lam, 1, 8, 0), u[va], i[va]), r[va])
else:
    rows = np.arange(len(r))
    last = last_liked(u, r, rows)
    rest = np.setdiff1d(rows, last[last >= 0])           # the test book is out of all of this
    last2 = last_liked(u, r, rest)                       # the liked book before it: validation
    rest2 = np.setdiff1d(rest, last2[last2 >= 0])
    target = np.where(last2 >= 0, i[last2], -1)
    users = np.sort(np.random.default_rng(7).choice(np.nonzero(last2 >= 0)[0], 10000, replace=False))
    seen = csr(u[rest2], i[rest2], np.ones(len(rest2)))
    use = rest2[r[rest2] >= 4] if liked else rest2
    X = csr(u[use], i[use], np.ones(len(use)))
    spec = spectrum(X) if model == "vectors" else None

    @note
    def score(*a):
        if model == "vectors":
            f = cell_scores(X, *a, spec=spec)
        else:
            B = cosine(X, *a) if model == "cosine" else ease(X, *a)
            f = lambda q: X[q] @ B
        return float((places(f, users, seen, target) < 10).mean())

top, end = climb(score, LADDERS[model], START[model])
save(top, end)
print(model, "best", top, "end of a ladder" if end else "", flush=True)
