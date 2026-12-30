# Counting recorded expert choices

Switch-Base with 64 experts (Google's T5X checkpoint `switch_classic/base/e64`, step 550,000), encoder blocks 2, 8
and 12, 32 pieces of 255 tokens from each of four kinds of text.

| File | What it does |
| --- | --- |
| `record_gapped.py` | runs the encoder on the texts plain and with 15% cut out, as in the model's training; writes `picks.json` |
| `picks.json` | the expert each token picked, one byte per token, base64. The plain picks equal those in `../mixture-of-experts/` |
| `routes.py` | reads the picks, splits each text into halves, holds the balancer and the time an expert takes |
| `note_numbers.py` | every number the note prints from them, and the small sums on weights; writes `numbers.json` |
| `check_balancer.py` | compares the balancer with DeepSeek's `eplb.py` on 2,100 layouts of random loads |
| `figure_data.py` | writes the data of the two figures, block 12, from the above |
| `validation.txt` | loss of `../mixture-of-experts/validate.py`, right ("noscale") and with attention scaled by 1/sqrt(64) ("scale") |

```sh
python record_gapped.py CKPT_NPY SENTENCEPIECE GO_WEBSITE TINYSHAKESPEARE MATH_NOTES
python note_numbers.py                 # needs numpy and scipy
python figure_data.py
python check_balancer.py DIR_OF_EPLB   # needs torch, and eplb.py from github.com/deepseek-ai/eplb
```

The texts: golang/website at 239da7f9, char-rnn's tinyshakespeare, this site's math/ folder at bd4d0fa5.
Seats and copies are always chosen on the first 16 pieces of a text and scored on the last 16. The note uses the picks
with gaps; `numbers.json` has the plain ones too. An expert's time is the longer of reading its weights once and the
arithmetic for its tokens, for an expert of DeepSeek-V3's size at the H100's peak rates. A batch of any size picks in the
recorded proportions. A copied expert's tokens are split evenly between its copies.

Run on 30 December 2026 on a 4-core x86 cloud machine without a GPU, Python 3 with numpy and scipy, fixed seeds.
These are counts, not timings.
