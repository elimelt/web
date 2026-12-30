"""A yes/no classifier that answers in seconds. The numbers the note prints about it come from here."""

import numpy as np


def output(clicked, weight):
    """Fit log-odds b by Newton's method."""
    b = 0.0
    for _ in range(100):
        p = 1 / (1 + np.exp(-b))
        slope = weight @ (clicked - p)
        curve = weight.sum() * p * (1 - p)
        b += slope / curve
    return np.exp(b)


# Shown 1,000 times, clicked 50 times,
# watched for 200 seconds after each click.
# output() fits a yes/no classifier
# to these rows and returns its odds.
clicked = np.arange(1000) < 50
seconds = np.where(clicked, 200, 0)

plain = output(clicked, np.ones(1000))
weight = np.where(clicked, seconds, 1)
timed = output(clicked, weight)
print(round(plain, 3))  # 0.053
print(round(timed, 1))  # 10.5
print(seconds.mean())  # 10.0


def output_exact(clicked, seconds):
    """The same fit with a second row for every click: not clicked, weight 1."""
    k = int(clicked.sum())
    labels = np.r_[clicked, np.zeros(k, bool)]
    return output(labels, np.r_[np.where(clicked, seconds, 1), np.ones(k)])


if __name__ == "__main__":
    rng = np.random.default_rng(0)
    for _ in range(1000):
        n = int(rng.integers(5, 200))
        c = np.arange(n) < rng.integers(1, n)
        t = np.where(c, rng.uniform(1, 600, n), 0)
        assert np.isclose(output(c, np.where(c, t, 1)), t.sum() / (n - c.sum()))
        assert np.isclose(output_exact(c, t), t.mean())
    print("1,000 random logs: total / unclicked; with the second row, total / shown")
