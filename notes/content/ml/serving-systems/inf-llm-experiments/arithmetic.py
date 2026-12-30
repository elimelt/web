"""Every number in the InfLLM note that the paper doesn't print itself."""

import json
from pathlib import Path

RESULTS = json.loads(Path(__file__).with_name("infinitebench.json").read_text())


def mean(values):
    return sum(values) / len(values)


# The typed-in rows average to what the paper prints.
for model in ("mistral", "llama3"):
    for name, row in RESULTS[model].items():
        assert abs(mean(row["scores"]) - row["average"]) < 0.06, (model, name)

# How much of the average gain comes from the three tasks that hide a fact.
for model in ("mistral", "llama3"):
    cut, inf = (RESULTS[model][k]["scores"] for k in ("cut", "infllm"))
    gains = [b - a for a, b in zip(cut, inf)]
    print(f"{model}: gain {mean(gains):.1f} points, {sum(gains[:2]) / sum(gains):.0%} from the first two tasks, {sum(gains[:3]) / sum(gains):.0%} from the first three")
    for name, row in RESULTS[model].items():
        print(f"  {name:10} mean of the last four tasks {mean(row['scores'][3:]):.1f}")

# Llama-1M reads the whole input, and does no better on the last four.
whole, looked = (mean(r["scores"][3:]) for r in (RESULTS["llama1m"], RESULTS["llama3"]["infllm"]))
print(f"last four: Llama-1M {whole:.1f}, Llama-3 with InfLLM {looked:.1f}")
assert (round(whole, 1), round(looked, 1)) == (25.5, 27.8)

# One attention step with Mistral's settings, for an input of 128,000 tokens.
FIRST, WINDOW, BLOCK, LOADED, SIGNS = 128, 4096, 128, 96, 4
read = FIRST + LOADED * BLOCK + WINDOW
stored = 128_000 - FIRST - WINDOW
print(f"keys read {read:,}; older keys {stored:,} in {stored // BLOCK} blocks, {stored // BLOCK * SIGNS:,} representative keys")
assert (read, stored) == (16_512, 123_776) and stored % BLOCK == 0

# Storage: 2 (K and V) x 32 layers x 8 KV heads x 128 numbers x 2 bytes.
per_token = 2 * 32 * 8 * 128 * 2
print(f"{per_token // 1024} KiB a token, {per_token * 1024 * 1024 / 2**30:.0f} GiB for 1,024K tokens")
assert per_token == 128 * 1024

# A block's score as the paper writes it, against one vector per block as the code stores it.
q, signs = [0.3, -1.2, 0.7], [[1, 2, 0], [0, 1, -1], [2, 0, 1], [1, 1, 1]]
dot = lambda a, b: sum(x * y for x, y in zip(a, b))
assert abs(sum(dot(q, k) for k in signs) - 4 * dot(q, [mean(c) for c in zip(*signs)])) < 1e-12
