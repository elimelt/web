# Experiments for "Decoder-only transformers"

Text: `data/tinyshakespeare/input.txt` from [karpathy/char-rnn](https://github.com/karpathy/char-rnn), 1,115,394 characters, sha256 `86c4e6aa…c565ed`.
The first 1,003,854 train, the last 111,540 are held out. All losses are nats a letter on the held-out part.

| File | What it does |
| --- | --- |
| `decoder_lab.py` | the model in NumPy with its backward pass, training, the cached decoder and its timing |
| `attention.py` | the two functions printed in the note; `test_attention.py` checks them against the trained model |
| `block.py` | the PyTorch block in the note; `test_block.py` loads the NumPy weights into it and compares |
| `lookahead.py` | everything about the model trained without a mask: loss by position, samples, which keys survive a new letter |
| `one_answer.py` | trains again to see when the positions before the last stop guessing (`forget`), what one graded letter a window is worth with the mask on (`last`), and whether keys survive when a full window moves on (`slide`) |
| `figure_data.py` | the weights and reference values for the figure that runs in the page |
| `gpt2_size.py` | GPT-2's parameters, and the multiply-adds of one cached step |
| `summarize.py` | `summary.json` from the older runs with and without position embeddings (`runs/`), timings and heads |

```sh
for s in 0 1 2; do for m in causal none; do
  OMP_NUM_THREADS=1 python decoder_lab.py train --mask $m --seed $s --data input.txt \
    --log_every 25 --out mask/$m-s$s.json --save weights/$m-s$s.npz
done; done
python lookahead.py --weights weights --data input.txt
python one_answer.py forget --seed 0 --data input.txt
python one_answer.py last --seed 0 --data input.txt
python one_answer.py slide --weights weights --data input.txt
python figure_data.py --weights weights --data input.txt
python test_attention.py --weights weights --data input.txt
python test_block.py --weights weights --data input.txt
python gpt2_size.py
```

Each training run takes about three minutes on one core. The weights (`.npz`) aren't kept here; the two that the page uses are, rounded to 8 bits, in `letter-loss/`.

- `mask/`, `lookahead.json`, `letter-loss/`: 29 December 2026, Python 3.13.18, NumPy 2.5.5, PyTorch for `test_block.py`, a shared 4-vCPU x86-64 cloud machine. No timings were taken there.
- `one-answer/`: 30 December 2026, seed 0, same machine and versions.
- `runs/`, `kvbench*.json`, `heads.json`: earlier in 2026, same versions, 4-vCPU Intel Xeon at 2.3 GHz, one BLAS thread on a core kept free for the timings.
- `figure/` belongs to an older figure (`KvAttention`) that the note no longer shows.
