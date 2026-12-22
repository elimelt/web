"""Writes rna-fold.fixture.json: OPT(1, n) from the ssi() function printed in
dynamic-programming.mdx, run through the note's own harness, on seeded random
RNA strings of length 20 to 60 and on the yeast tRNA-Phe sequence.

Run from this directory: python3 -I rna-fold.gen.py
"""
import json
import pathlib
import random
import sys

HARNESS = pathlib.Path(__file__).resolve().parents[4] / "content/algorithms/design-techniques/dp-harness"
sys.path.insert(0, str(HARNESS))
import note_code  # noqa: E402

ssi = note_code.load()["ssi"]
rng = random.Random(20261222)
cases = []
for _ in range(60):
    n = rng.randint(20, 60)
    s = "".join(rng.choice("ACGU") for _ in range(n))
    cases.append({"seq": s, "opt": ssi(s)})
trna = "GCGGAUUUAGCUCAGUUGGGAGAGCGCCAGACUGAAGAUCUGGAGGUCCUGUGUUCGAUCCACAGAAUUCGCACCA"
cases.append({"seq": trna, "opt": ssi(trna)})
out = pathlib.Path(__file__).with_name("rna-fold.fixture.json")
out.write_text(json.dumps({"source": "ssi() from dynamic-programming.mdx via dp-harness/note_code.py", "cases": cases}, indent=1) + "\n")
print(len(cases), "cases; tRNA OPT =", cases[-1]["opt"])
