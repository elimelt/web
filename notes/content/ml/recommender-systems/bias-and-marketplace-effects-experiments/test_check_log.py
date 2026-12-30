"""check_log.gain against gain.py's "differ" estimate, and gain.py's others
against ope.py's estimates of the new model's value, on 300 simulated logs.

  python test_check_log.py
"""
import json
from collections import namedtuple

import numpy as np

import check_log
import gain
import ope
from prep import from_json

Row = namedtuple("Row", "x shown p reward")
m = from_json(json.load(open("ope-digits.json")))
Phi = ope.features(m)
none = 0
for seed in range(300):
    eps = [0.01, 0.05, 0.2][seed % 3]
    want = gain.one_log(m, Phi, eps, 1000, [m["cand"]], np.random.default_rng(seed))[0]
    i, a = ope.draw_log(m, eps, 1000, np.random.default_rng(seed))
    value = ope.estimate(m, Phi, eps, i, a)
    swap = ope.estimate({**m, "cand": m["prod"]}, Phi, eps, i, a)
    for k in ("ips", "snips", "dm", "dr"):
        assert abs(value[k] - swap[k] - want[k]) < 1e-9, k
    p = np.where(a == m["prod"][i], 1 - eps + eps / 10, eps / 10)
    log = [Row(int(x), int(c), float(q), int(c == m["y"][x])) for x, c, q in zip(i, a, p)]
    got, rows = check_log.gain(log, lambda x: int(m["prod"][x]), lambda x: int(m["cand"][x]))
    assert rows == want["rows"]
    if got is None:
        none += 1
        assert np.isnan(want["differ"])
    else:
        assert abs(got - want["differ"]) < 1e-12
print("300 logs agree,", none, "without an answer")
