# Scripts behind the note on recurrent networks

Python 3.13.18, PyTorch 2.16.0, NumPy 2.5.5, one thread each, on a 4-CPU Intel Xeon at 2.30 GHz with no GPU.
`input.txt` is [tinyshakespeare](https://github.com/karpathy/char-rnn/tree/master/data/tinyshakespeare).

| Script | What it makes | Date |
| --- | --- | --- |
| `recall.py` | the recall game: `results/recall.jsonl`, one line per run, and `results/recall.json`, which the page reads. About 40 CPU minutes | 2026-12-29 |
| `start.py` | the factor per step before training: `results/start.json` | 2026-12-29 |
| `context.py input.txt` | the loss when only the last k letters are read: `results/context.json` | 2026-12-29 |
| `scan.py` | the listing on the page, checked against a loop | 2026-12-29 |
| `shrink.py input.txt` | `figure/weights8.bin` from `figure/weights.bin.gz`, and `figure/reference8.json` for the figure's test | 2026-12-29 |
| `rnn_lab.py`, `summarize.py` | the three Shakespeare models, three seeds each: `runs/` and `summary.json`. NumPy only, with its own gradient check | 2026-12-22 |
| `export_figure.py` | `figure/weights.bin.gz` and `figure/initial.json`, used by the page before 2026-12-29 | 2026-12-22 |
