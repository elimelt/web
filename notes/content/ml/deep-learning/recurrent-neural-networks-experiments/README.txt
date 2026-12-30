# Scripts behind the note on recurrent networks

Python 3.13.18, PyTorch 2.16.0, NumPy 2.5.5, one thread each, on a 4-CPU Intel Xeon at 2.30 GHz with no GPU.
`input.txt` is [tinyshakespeare](https://github.com/karpathy/char-rnn/tree/master/data/tinyshakespeare).

| Script | What it makes | Date |
| --- | --- | --- |
| `recall.py` | the recall game: `results/recall.jsonl`, one line per run, and `results/recall.json`, which the page reads | 2026-12-29 |
| `start.py` | the factor per step before training: `results/start.json` | 2026-12-29 |
| `drift.py` | the factor of the tanh network over its first 200 updates: `results/drift.json` | 2026-12-30 |
| `restart.py` | the tanh Shakespeare model started with a factor near 1, at a rate of 0.002: `runs/vanilla-x1.2-s*.json` | 2026-12-30 |
| `shakespeare.py` | the Shakespeare models at several learning rates, and what letters over 20 back are worth to them: `results/shakespeare.json` | 2026-12-30 |
| `recall.py one ... RATE` | the recall game at other learning rates: `results/recall-rates.jsonl`, each line with its rate in front | 2026-12-30 |
| `scan.py` | the listing on the page, checked against a loop | 2026-12-29 |
| `shrink.py tanh.npz lstm.npz input.txt` | `figure/weights8.bin` from two networks of `shakespeare.py`, and `figure/reference8.json` for the figure's test | 2026-12-30 |
| `rnn_lab.py`, `summarize.py` | the three Shakespeare models, three seeds each at a rate of 0.002: `runs/` and `summary.json`. NumPy only, with its own gradient check | 2026-12-22 |
| `export_figure.py` | `figure/weights.bin.gz` and `figure/initial.json`, used by the page before 2026-12-29 | 2026-12-22 |
