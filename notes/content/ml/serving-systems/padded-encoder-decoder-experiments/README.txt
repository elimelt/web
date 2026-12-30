# Cutting Whisper's padding

What the note prints, and the script that made it. Run on 29 and 30 December 2026, Python 3.13.18, torch 2.16.0, numpy 2.5.5,
onnx and onnxruntime from PyPI. Times from 30 December, on a 4-core cloud machine (Intel Xeon, 2.1 GHz, 2 MB of L2 per core).

Weights and recordings, both downloaded by hand:

```sh
curl -LO https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-whisper-tiny.en.tar.bz2  # also base.en, small.en
curl -LO https://raw.githubusercontent.com/nltk/nltk_data/gh-pages/packages/corpora/timit.zip   # 160 sentences, CC BY-NC-SA
```

| Script | What it does |
| --- | --- |
| `pruner.py` | the cut, printed in the note. `python test_pruner.py` checks it |
| `whisper_torch.py` | Whisper's English models in torch. Run as a program it compares itself with the export |
| `cuts.py`, `summarize_cuts.py` | every cut over every sentence -> `results/cuts-*.json`, `results/strategies-*.json` (counts only, no transcripts) |
| `cuts.py ... strategies` | the fixed margin and the percentage at several settings; tiny.en's are in its `cuts` file |
| `figure_data.py` | five recordings' transcripts and the grid of counts -> the first figure's `data.json` |
| `hidden.py` | encode the whole window, hide parts from the decoder -> `results/hidden-tiny.en.json` |
| `looking.py`, `attention_profile.py` | where attention goes -> `results/looking-*.json`, the attention figure's `data.json` |
| `stops.py`, `summarize_stops.py` | other stopping rules on the same cuts -> `results/stops-tiny.en.json` |
| `timing.py` | times with the machine to itself, 9 runs, sentence dr4-falr0/sa2 -> `results/timing.json` |
| `score_table.py` | one layer's table of scores, stored or not -> `results/score_table.json` |

`results/timing-first-run.json` is a run of the day before on another machine (2.3 GHz), much noisier at long windows. The note
doesn't print it.

`whisper_cost.py`, `summarize.py`, `packing_reference.py`, `cost_model.json` and `raw/` belong to the note's earlier version,
which timed a NumPy model with random weights. The note no longer uses them.
