"""The right backward pass and versions of it with one line wrong.

network.py is printed in the note with one mistake in it. Everything here is
made from that file by replacing single lines, so what is measured is what the
reader sees. `load("mask")` is network.py as it stands.
"""
from pathlib import Path
from types import SimpleNamespace

import numpy as np

SOURCE = (Path(__file__).parent / "network.py").read_text()
WRONG = '    d1 = d2 @ p["W2"]\n'
RIGHT = '    d1 = (d2 @ p["W2"]) * (z1 > 0)\n'
assert SOURCE.count(WRONG) == 1

W1_LINE = '        "W1": d1.T @ X,\n'
B1_LINE = '        "b1": d1.sum(axis=0),\n'
MEAN = "    d2 = d2 / len(y)\n"

#: name -> (the right line, the line in its place)
MISTAKES = {
    "mask": (RIGHT, WRONG),
    "axis": (B1_LINE, '        "b1": d1.sum(),\n'),
    "transpose": (W1_LINE, '        "W1": X.T @ d1,\n'),
    "frozen": (RIGHT, "    d1 = np.zeros_like(z1)\n"),
    "extra": (MEAN, "    d2 = d2 * P * (1 - P) / len(y)\n"),
    "random": (RIGHT, "    d1 = (d2 @ R) * (z1 > 0)\n"),
    "sum": (MEAN, ""),
    "sign": (RIGHT, '    d1 = -(d2 @ p["W2"]) * (z1 > 0)\n'),
}


def load(name=None, seed=99):
    """network.py with the mask put back, then with mistake `name` planted."""
    text = SOURCE.replace(WRONG, RIGHT)
    if name:
        right, wrong = MISTAKES[name]
        assert text.count(right) == 1, name
        text = text.replace(right, wrong)
    R = np.random.default_rng(seed).normal(0, (2 / 64) ** 0.5, (10, 64))
    space = {"__name__": "network", "R": R}
    exec(compile(text, "network.py", "exec"), space)
    return SimpleNamespace(**space)
