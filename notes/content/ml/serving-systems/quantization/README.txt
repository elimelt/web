# Experiments for the quantization note

`shared_scales.py` recomputes, in numpy, every number that the note and its figure give about the recorded layer, and writes
`shared-scales.json`. The figure's tests compare their TypeScript with that file.

python3 shared_scales.py                                 # about 10 s
npm test -- ml/serving-systems/quantization              # in notes/

The whole-model results (`results.json`) come from the older scripts and take about two and a half hours on 4 cores:

| File | What it does |
| --- | --- |
| `convert.py` | turns a T5 v1.1 LM-adapted TensorFlow checkpoint (`t5.1.1.lm100k.{small,base,large}`) into an `.npz` |
| `prep_text.py`, `data.py` | clean the Go blog posts of golang/website at commit `9d2e951d`, split them, build the windows |
| `t5.py`, `quant.py` | the forward pass with a hook on every matrix, and the formats and methods |
| `run.py`, `merge.py` | run the stages, collect `results.json` |
| `outlier-layer.json` | inputs and 16 weight columns of `enc.8.ffn.wo` for 24 tokens (`run.py figure`) |
| `figure_check.py`, `figure-check.json` | the reference of the note's earlier figure |

Text: 210 posts, 41 for calibration and 169 for evaluation; 256 windows of 128 encoder and 64 decoder tokens. Intervals are paired
bootstraps over windows. Calibrated methods use three sets of 64 windows. GPTQ: 1% damping, blocks of 128, no `--act-order`. AWQ: 21
values of the exponent, groups of 128 with a zero point.

Whole-model runs: 13 November 2026, Python 3.13.18, numpy 2.5.3, 4 cores of an Intel Xeon at 2.1 GHz. `run.py blocks` (INT3 in blocks of 16):
30 December 2026, numpy 2.5.5; its other run, INT4 in blocks of 128, repeats November's result to the last digit. The tokenizer is
`gs://t5-data/vocabs/cc_all.32000/sentencepiece.model`. `shared_scales.py`: 30
December 2026, the same Python, numpy 2.5.5. No timing and no GPU in either.
