"""NumPy reference for test/csls-hubs.test.mjs, written to
csls-hubs.fixture.json: from the exported similarity matrix beside the
missing-link-discovery note, each note's local density (mean cosine to its
ten nearest other notes, as LOCAL_DENSITY_NEIGHBORS in the candidate
generator), the CSLS score of generator.py, csls = 2 cos(a, b) - r(a) - r(b),
and both top-10 lists of every note (ties to the lower index).

  python3 csls-hubs.gen.py
"""
import base64
import json
from pathlib import Path

import numpy as np

HERE = Path(__file__).parent
DATA = HERE / "../../../../content/ml/nlp/missing-link-discovery-csls-hubs/csls-hubs.json"
K = 10

d = json.loads(DATA.read_text())
n = d["n"]
upper = np.frombuffer(base64.b64decode(d["upper"]), "<f2").astype(np.float64)
S = np.zeros((n, n))
S[np.triu_indices(n, 1)] = upper
S = S + S.T
np.fill_diagonal(S, -np.inf)
r = np.sort(S, axis=1)[:, -K:].mean(axis=1)
C = 2 * S - r[:, None] - r[None, :]
np.fill_diagonal(C, -np.inf)


def tops(M):
    return np.argsort(-M, axis=1, kind="stable")[:, :K].tolist()


out = {"n": n, "r": [round(v, 12) for v in r.tolist()], "cos": tops(S), "csls": tops(C)}
(HERE / "csls-hubs.fixture.json").write_text(json.dumps(out))
print("wrote", n, "notes")
