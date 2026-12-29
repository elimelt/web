"""Prompt templates from the prompting note.

They only build text. `generate` and `search` stand for a
model call and a search call and are passed in.
"""
from math import comb


def few_shot(instruction, examples, query):
    parts = [f"<instructions>\n{instruction}\n</instructions>"]
    for x, y in examples:
        parts.append(
            f"<example>\nInput: {x}\nOutput: {y}\n</example>")
    parts.append(f"Input: {query}\nOutput:")
    return "\n\n".join(parts)


REVIEWS = few_shot(
    "Classify the sentiment of the review"
    " as positive or negative.",
    [("The battery lasts two days.", "positive"),
     ("It stopped charging after a week.", "negative")],
    "The screen scratches easily.",
)


ONLY_THESE = (
    "Answer using only the passages above and cite them"
    " by number. If they do not contain the answer, say so.")


def with_passages(question, passages, rule=ONLY_THESE):
    numbered = [f"[{i}] {p}" for i, p in enumerate(passages, 1)]
    return "\n\n".join(
        [*numbered, f"Question: {question}\n{rule}\nAnswer:"])


TENNIS = """\
Q: Roger has 5 tennis balls. He buys 2 more cans of
tennis balls. Each can has 3 tennis balls. How many
tennis balls does he have now?
A: Roger started with 5 balls. 2 cans of 3 tennis
balls each is 6 tennis balls. 5 + 6 = 11.
The answer is 11."""


def worked_steps(problem, exemplars=(TENNIS,)):
    return "\n\n".join([*exemplars, f"Q: {problem}\nA:"])


def step_by_step(problem, generate):
    prompt = f"Q: {problem}\nA: Let's think step by step."
    steps = generate(prompt)
    return generate(
        f"{prompt} {steps}\n"
        "Therefore, the answer (arabic numerals) is")


DEMO = """\
Question: Who lived longer, Muhammad Ali or Alan Turing?
Are follow up questions needed here: Yes.
Follow up: At what age did Muhammad Ali die?
Intermediate answer: Muhammad Ali died at age 74.
Follow up: At what age did Alan Turing die?
Intermediate answer: Alan Turing died at age 41.
So the final answer is: Muhammad Ali"""

FINAL = "So the final answer is:"


def self_ask(question, generate, search, hops=4):
    text = (f"{DEMO}\n\nQuestion: {question}\n"
            "Are follow up questions needed here:")
    for _ in range(hops):
        out = generate(text, stop=["Intermediate answer:"])
        text += out
        if FINAL in out:
            return out.split(FINAL)[-1].strip()
        if "Follow up:" not in out:
            return None
        asked = out.split("Follow up:")[-1].strip()
        text += f"Intermediate answer: {search(asked)}\n"
    return None


def critique(prompt, failures):
    # failures: (input, output, expected), all wrong
    shown = "\n\n".join(
        f"Input: {x}\nOutput: {y}\nExpected: {e}"
        for x, y, e in failures)
    return f"""\
A language model was given this prompt:
"{prompt}"

It produced these incorrect outputs:

{shown}

List the weaknesses of the prompt that could explain
these errors. Then write an improved prompt that fixes
them."""


def luck(fixed, broke):
    # Chance that a fair coin does at least this well.
    n = fixed + broke
    return sum(comb(n, k) for k in range(fixed, n + 1)) / 2**n
