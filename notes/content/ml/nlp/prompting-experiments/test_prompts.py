"""Runs every template with scripted stand-ins for the model and the search.

python3 test_prompts.py          checks
python3 test_prompts.py --write  also rewrites the trace the page's figure draws
"""
import json
import sys
from pathlib import Path

from scipy.stats import binomtest

import prompts as p

HERE = Path(__file__).parent

assert p.REVIEWS == """<instructions>
Classify the sentiment of the review as positive or negative.
</instructions>

<example>
Input: The battery lasts two days.
Output: positive
</example>

<example>
Input: It stopped charging after a week.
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
assert p.self_ask(QUESTION, lambda t, stop: " Yes.\nFollow up: When was superconductivity discovered?\n", lambda q: "1911") is None

assert "Input: a\nOutput: b\nExpected: c" in p.critique("Do it.", [("a", "b", "c")])

for fixed in range(41):
    for broke in range(41):
        if fixed + broke:
            want = binomtest(fixed, fixed + broke, 0.5, alternative="greater").pvalue
            assert abs(p.luck(fixed, broke) - want) < 1e-12
print("luck(7, 3) =", round(p.luck(7, 3), 4), " luck(9, 3) =", round(p.luck(9, 3), 4),
      " luck(10, 3) =", round(p.luck(10, 3), 4), " luck(70, 30) =", p.luck(70, 30))

out = json.dumps(trace, indent=1) + "\n"
if "--write" in sys.argv:
    (HERE / "self_ask_trace.json").write_text(out)
assert (HERE / "self_ask_trace.json").read_text() == out
print("all templates run")
