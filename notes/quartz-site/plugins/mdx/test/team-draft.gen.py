"""Reference merged lists for test/team-draft.test.mjs, written to
team-draft.fixture.json. Team-draft interleaving written from the pseudo-code
in Chapelle, Joachims, Radlinski and Yue (2012), Algorithm 2, run on the
figure's popularity and item-kNN lists with random coin sequences; the test
feeds the same coins to the figure's model.

  python3 team-draft.gen.py
"""
import json
import random
from pathlib import Path

HERE = Path(__file__).parent
DATA = HERE / "../../../../content/ml/recommender-systems/bias-and-marketplace-effects-experiments/team-draft.json"


def team_draft(A, B, bits, k=10):
    I, team_a, team_b = [], set(), set()
    bits = iter(bits)
    while len(I) < k and any(a not in I for a in A) and any(b not in I for b in B):
        if len(team_a) < len(team_b) or (len(team_a) == len(team_b) and next(bits) == 1):
            pick = next(a for a in A if a not in I)
            team_a.add(pick)
        else:
            pick = next(b for b in B if b not in I)
            team_b.add(pick)
        I.append(pick)
    return I, ["A" if d in team_a else "B" for d in I]


rng = random.Random(4)
data = json.loads(DATA.read_text())
cases = []
for u in data["users"]:
    for _ in range(25):
        bits = [rng.randint(0, 1) for _ in range(20)]
        for A, B in ((u["pop"], u["knn"]), (u["knn"], u["pop"])):
            merged, teams = team_draft(A, B, bits)
            cases.append({"A": A, "B": B, "bits": bits, "list": merged, "team": teams})
# Lists of unequal length and heavy overlap, to reach the early stop.
for _ in range(100):
    pool = list(range(15))
    A = rng.sample(pool, rng.randint(1, 8))
    B = rng.sample(pool, rng.randint(1, 8))
    bits = [rng.randint(0, 1) for _ in range(20)]
    merged, teams = team_draft(A, B, bits)
    cases.append({"A": A, "B": B, "bits": bits, "list": merged, "team": teams})
(HERE / "team-draft.fixture.json").write_text(json.dumps(cases))
print(len(cases), "cases")
