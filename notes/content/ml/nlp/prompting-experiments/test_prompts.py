"""Runs every template with scripted stand-ins for the model and the search.

python3 test_prompts.py          checks
python3 test_prompts.py --write  also rewrites the trace the page's figure draws
"""
import json
import sys
from pathlib import Path

import numpy as np
from scipy.stats import binom, binomtest

import prompts as p

HERE = Path(__file__).parent

assert p.REVIEWS == """<instructions>
Classify the sentiment of the review
as positive or negative.
</instructions>

<example>
Input: The battery lasts two days.
Output: positive
</example>

<example>
Input: It died after a week.
Output: negative
</example>

Input: The screen scratches easily.
Output:"""
assert (HERE / "reviews.txt").read_text().rstrip("\n") == p.REVIEWS

assert p.with_passages("Who?", ["Ada.", "Bob."]) == (
    "[1] Ada.\n\n[2] Bob.\n\nQuestion: Who?\n" + p.ONLY_THESE + "\nAnswer:")

assert p.worked_steps("How many?").endswith("The answer is 11.\n\nQ: How many?\nA:")

seen = []
def two_calls(prompt):
    seen.append(prompt)
    return "2 + 2 = 4." if len(seen) == 1 else " 4"
assert p.step_by_step("What is 2 + 2?", two_calls) == " 4"
assert seen[0] == "Q: What is 2 + 2?\nA: Let's think step by step."
assert seen[1] == seen[0] + " 2 + 2 = 4.\nTherefore, the answer (arabic numerals) is"

# The question is the one in figure 2 of Press et al. (2022). The model is a script.
QUESTION = "Who was president of the U.S. when superconductivity was discovered?"
SCRIPT = [
    " Yes.\nFollow up: When was superconductivity discovered?\n",
    "Follow up: Who was president of the U.S. in 1911?\n",
    "So the final answer is: William Howard Taft",
]
FACTS = {
    "When was superconductivity discovered?": "Superconductivity was discovered in 1911.",
    "Who was president of the U.S. in 1911?": "William Howard Taft was president in 1911.",
}
trace, calls = [], []
def generate(text, stop):
    assert stop == ["Intermediate answer:"]
    if calls:
        assert text.endswith(trace[-1]["text"] + "\n")
    calls.append(text)
    out = SCRIPT[len(calls) - 1]
    trace.append({"by": "model", "text": out.strip("\n")})
    return out
def search(q):
    trace.append({"by": "search", "text": f"Intermediate answer: {FACTS[q]}"})
    return FACTS[q]
assert p.self_ask(QUESTION, generate, search) == "William Howard Taft"
assert len(calls) == 3
trace.insert(0, {"by": "you", "text": calls[0].split("\n\n")[-1]})

# A model that ignores the format, and one that never finishes, both end without an answer.
assert p.self_ask(QUESTION, lambda t, stop: "Taft, I think.", search) is None
looked = []
assert p.self_ask(QUESTION, lambda t, stop: " Yes.\nFollow up: When was superconductivity discovered?\n", lambda q: looked.append(q) or "1911", hops=4) is None
assert len(looked) == 4

# A base model that answers and then invents the next question, with and without follow-ups of its own.
for tail in ("\n\nQuestion: Who was born first?\nAre follow up questions needed here: Yes.\nFollow up: When was Taft born?\n",
             "\n\nQuestion: Is water wet?\nAre follow up questions needed here: No.\nSo the final answer is: Yes"):
    assert p.self_ask(QUESTION, lambda t, stop: " No.\nSo the final answer is: William Howard Taft" + tail, search) == "William Howard Taft"

# Four lookups fit in hops=4, with the final answer on the fifth call.
four = iter([" Yes.\nFollow up: a\n", "Follow up: b\n", "Follow up: c\n", "Follow up: d\n", "So the final answer is: e"])
assert p.self_ask(QUESTION, lambda t, stop: next(four), str.upper, hops=4) == "e"

assert "Input: a\nOutput: b\nExpected: c" in p.critique("Do it.", [("a", "b", "c")])

for fixed in range(41):
    for broke in range(41):
        if fixed + broke:
            want = binomtest(fixed, fixed + broke, 0.5, alternative="greater").pvalue
            assert abs(p.luck(fixed, broke) - want) < 1e-12
def passes(questions, fixes, breaks, cutoff=0.05):
    """Chance that a rewrite with these true rates of fixing and breaking gets luck() under the cutoff."""
    total = 0.0
    n = np.arange(questions + 1)
    for n, weight in zip(n, binom.pmf(n, questions, fixes + breaks)):
        f = np.arange(n + 1)
        good = binom.sf(f - 1, n, 0.5) <= cutoff
        total += weight * binom.pmf(f, n, fixes / (fixes + breaks))[good].sum()
    return total

power = {q: round(passes(q, 12 / 50, 7 / 50), 3) for q in (50, 100, 200, 300)}
print("chance of passing at 24% fixed, 14% broken:", power)
rng = np.random.default_rng(0)
for q in (50, 300):
    draws = rng.multinomial(q, [0.24, 0.14, 0.62], size=20000)
    simulated = np.mean([p.luck(int(f), int(b)) <= 0.05 for f, b, _ in draws])
    assert abs(simulated - power[q]) < 0.015, (q, simulated)
assert min(f for f in range(3, 30) if 2 * p.luck(f, 3) <= 0.05) == 12

print("luck(7, 3) =", round(p.luck(7, 3), 4), " luck(9, 3) =", round(p.luck(9, 3), 4),
      " luck(10, 3) =", round(p.luck(10, 3), 4), " luck(70, 30) =", p.luck(70, 30))

out = json.dumps(trace, indent=1) + "\n"
if "--write" in sys.argv:
    (HERE / "self_ask_trace.json").write_text(out)
assert (HERE / "self_ask_trace.json").read_text() == out
print("all templates run")
