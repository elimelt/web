"""python3 test_bpe.py: the printed code against bpe_reference.py's merge."""
import random
import bpe_reference as ref
from bpe import apply_bpe, learn_bpe, merge

six = "low lowest newer wider new width".split()
assert ["".join(m) for m in learn_bpe(six, 6)] == ["lo", "low", "ne", "new", "er", "wi"]
assert apply_bpe("lower", learn_bpe(six, 6)) == ["low", "er"]
assert merge("e i the r", "i", "t") == "e i the r"
assert "e i the r".replace("i t", "it") == "e ithe r"
assert merge("a a a", "a", "a") == "aa a" and merge(r"\ 1", "\\", "1") == r"\1"
rng = random.Random(0)
for _ in range(200):
    ws = ["".join(rng.choice("abcd") for _ in range(rng.randint(1, 8))) for _ in range(5)]
    state = [ref.SEP.join(w) for w in ws]; got = learn_bpe(ws, 6)
    for a, b in got: state = [ref.merge(w, a, b) for w in state]
    assert [apply_bpe(w, got) for w in ws] == [w.split(ref.SEP) for w in state]
print("ok")
