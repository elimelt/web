# Scripts behind "Sparsity and Pruning in LLM Serving Systems"

Every number the note prints about T5 or about CSR comes from here. Numbers from papers are linked in the note.

| File | What it does | Writes |
| --- | --- | --- |
| `prune.py` | magnitude, Wanda and SparseGPT masks | |
| `run.py`, `merge.py` | the pruning tables (November 2026) | `results.json` |
| `sparse_speed.py` | CSR against a dense product, one core (November 2026) | in `results.json` |
| `combined.py` | pruning and rounding together, against rounding alone, at the same bytes (December 2026) | `combined.json` |
| `patterns.py` | half of the feed-forward weights removed in any place, two of four, and as whole units (December 2026) | `combined.json` |
| `trade.py` | collects runs for the plot of pruning against rounding | `combined.json`, `trade.json` |
| `tilts.py` | the figure's cuts on the whole model, where Wanda's gain comes from, and Shakespeare as the sample (December 2026) | `tilts.json` |
| `tilt_data.py` | the output in the figure with the tilting cut, and the same cuts on every encoder matrix | `tilt.json`, `tilt-check.json` |
| `*_test.py` | `combined.py` and `patterns.py` against the other implementations and a plain solver | |
| `figure_check.py`, `prune-layer.json` | the older figure's data; the drawing of three patterns uses its layer | |

To run the model experiments, get `t5.1.1.lm100k.base` and the vocabulary from `gs://t5-data` and check out
github.com/golang/website at `239da7f`, then:

```sh
pip install numpy scipy sentencepiece tensorflow-cpu   # TensorFlow only reads the checkpoint
python3 ../quantization/convert.py CKPT_PREFIX work/base.npz
python3 ../quantization/prep_text.py GO_WEBSITE_DIR SHAKESPEARE_TXT work/text
export MODEL_DIR=work TEXT_DIR=work/text SPM=work/ckpt/spm.model OUT_DIR=work/out
python3 combined_test.py && python3 patterns_test.py
for s in 0 1 2; do python3 combined.py $s; done && python3 patterns.py 0   # one core, about 1.5 GB
python3 trade.py && python3 tilt_data.py
for s in angles loud sample collect; do python3 tilts.py $s; done
```

The two checkouts that the older pruning and rounding runs name, `239da7f` and `9d2e951d`, give the same text to the byte
and so the same windows. Python 3.13, numpy 2.5, on 4 cores of an Intel Xeon at 2.1 to 2.3 GHz. No GPU was used.
