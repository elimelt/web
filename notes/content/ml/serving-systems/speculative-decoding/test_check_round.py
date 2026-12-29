"""Does check() leave the target's distribution alone? python3 test_check_round.py

Two made-up models over five words, each a table of next-word chances that
depend on the last word. Rounds are joined until three words are out. Instead of
sampling, every guess, every coin and every replacement is tried in turn and
its chance added up, which gives the exact chance of each of the 125 texts.
The right rule has to give the target's, and the wrong rule, which draws again from
the target, has to miss. Takes a few seconds.
"""

import inspect

import numpy as np

import check_round
from check_round import check

V, GUESSES, LENGTH = 5, 2, 3


class Coin:
    """Stands for rng.random(): comparing it with a chance takes both sides."""

    def __init__(self, paths):
        self.paths = paths

    def __lt__(self, chance):
        keep = min(1.0, float(chance))
        return self.paths.pick([1 - keep, keep]) == 1


class Paths:
    """A random generator that walks every path of a function, one per run."""

    def __init__(self):
        self.plan, self.at, self.chance = [], 0, 1.0

    def pick(self, chances):
        if self.at == len(self.plan):
            self.plan.append([0, chances])
        i = self.plan[self.at][0]
        self.at += 1
        self.chance *= chances[i]
        return i

    def random(self):
        return Coin(self)

    def choice(self, n, p):
        return self.pick(list(p))

    def all(self, run):
        while True:
            self.at, self.chance = 0, 1.0
            result = run(self)
            yield result, self.chance
            while self.plan and self.plan[-1][0] == len(self.plan[-1][1]) - 1:
                self.plan.pop()
            if not self.plan:
                return
            self.plan[-1][0] += 1


def a_round(last, target, draft, rule):
    """Exact chance of everything one round can write after the word `last`."""
    out = {}

    def run(rng):
        seen = [last]
        for _ in range(GUESSES):
            seen.append(rng.choice(V, draft[seen[-1]]))
            if draft[seen[-2]][seen[-1]] == 0:
                return None  # a guess the draft never makes
        return tuple(int(x) for x in rule(seen[1:], draft[seen[:-1]], target[seen], rng))

    for words, chance in Paths().all(run):
        if words is not None and chance:
            out[words] = out.get(words, 0) + chance
    return out


def texts(target, draft, rule):
    rounds = [a_round(w, target, draft, rule) for w in range(V)]
    done, open_ = np.zeros((V,) * LENGTH), {(0,): 1.0}
    while open_:
        grown = {}
        for text, chance in open_.items():
            for words, c in rounds[text[-1]].items():
                new = text + words
                if len(new) > LENGTH:
                    done[new[1 : LENGTH + 1]] += chance * c
                else:
                    grown[new] = grown.get(new, 0) + chance * c
        open_ = grown
    return done


def tables(kind, rng):
    target = rng.dirichlet(np.ones(V) * 0.7, V)
    if kind == "unrelated":
        return target, rng.dirichlet(np.ones(V) * 0.7, V)
    if kind == "close":
        return target, 0.9 * target + 0.1 * rng.dirichlet(np.ones(V), V)
    draft = np.zeros((V, V))  # always says word 0
    draft[:, 0] = 1
    return target, draft


source = inspect.getsource(check)
assert source.count("np.maximum(t - d, 0)") == 1
scope = {"np": np}
exec(source.replace("np.maximum(t - d, 0)", "t"), scope)
wrong = scope["check"]

if __name__ == "__main__":
    assert max(map(len, open(check_round.__file__).read().splitlines())) <= 72
    for i, kind in enumerate(["unrelated", "close", "one word"]):
        target, draft = tables(kind, np.random.default_rng(i))
        exact = target[0][:, None, None] * target[:, :, None] * target[None]
        right, bad = (np.abs(texts(target, draft, r) - exact).sum() / 2 for r in (check, wrong))
        print(f"{kind:10} share of texts misplaced: right rule {right:.1e}, draw again {bad:.3f}")
        assert right < 1e-9 < 0.005 < bad

    # And with a real generator: 20,000 first words, against the target's chances.
    rng = np.random.default_rng(5)
    target, draft = tables("unrelated", rng)
    seen = np.zeros(V)
    for _ in range(20_000):
        x = rng.choice(V, p=draft[0])
        seen[check([x], draft[[0]], target[[0, x]], rng)[0]] += 1 / 20_000
    assert np.abs(seen - target[0]).max() < 0.015
