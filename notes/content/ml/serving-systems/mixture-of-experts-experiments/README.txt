# Counting recorded expert choices

The choices themselves were recorded with the scripts in `../mixture-of-experts/` (Switch-Base with 64 experts,
encoder blocks 2, 8 and 12, 8,192 tokens each of four kinds of text). Nothing here runs the model again.

| File | What it does |
| --- | --- |
| `routes.py` | reads the choices, splits each text into halves, and holds the balancer |
| `note_numbers.py` | every number the note prints from them, and the small sums on weights; writes `numbers.json` |
| `check_balancer.py` | compares the balancer with DeepSeek's `eplb.py` on 2,100 layouts of random loads |
| `figure_data.py` | writes the data of the two figures, block 12, from the above |

```sh
python note_numbers.py                 # 10 s, needs numpy and scipy
python figure_data.py
python check_balancer.py DIR_OF_EPLB   # needs torch, and eplb.py from github.com/deepseek-ai/eplb
```

Seats and copies are always chosen on the first half of a text and scored on the second. A GPU's load is the number
of tokens at its experts, and a copied expert's tokens are split evenly between its copies.

Run on 29 December 2026 on a 4-core x86 cloud machine without a GPU, Python 3 with numpy and scipy, fixed seeds.
These are counts, not timings.
