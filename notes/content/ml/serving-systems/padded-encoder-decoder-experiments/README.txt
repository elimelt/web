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
| `after_sound.py` | the same with 50 to 800 positions after the sound -> `results/after_sound-tiny.en.json` |
| `looking.py`, `attention_profile.py` | where attention goes -> `results/looking-*.json`, the attention figure's `data.json` |
| `stops.py`, `summarize_stops.py` | other stopping rules on the same cuts -> `results/stops-tiny.en.json` |
| `stop_rule.py` | timestamps and whisper.cpp's stop, old and new -> `results/stop_rule-tiny.en.json` |
| `batched.py` | short sentences cut to match a longer one -> `results/batched-tiny.en.json` |
| `timing.py` | times with the machine to itself, 9 runs, sentence dr4-falr0/sa2 -> `results/timing.json` |
| `breakdown.py` | the same sentence, stage by stage -> `results/breakdown.json` |
| `score_table.py` | one layer's table of scores, stored or not -> `results/score_table.json` |

`results/timing-first-run.json` is a run of the day before on another machine (2.3 GHz), much noisier at long windows. The note
doesn't print it.

`whisper_cost.py`, `summarize.py`, `packing_reference.py`, `cost_model.json` and `raw/` belong to the note's earlier version,
which timed a NumPy model with random weights. The note no longer uses them.

Not in a results file: before positions are added, the stem's padding rows equal row 1,000 bit for bit in all 160 sentences for
tiny.en (12 for base.en), but for the first one or two after the sound and the last. And one layer of `score_table.py` at 1,500
positions takes 14,058 page faults a run with new memory, none with reused memory or torch's routine.
