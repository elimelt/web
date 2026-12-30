# Batching: scripts and results

| File | What it is |
| --- | --- |
| `serve.py` | The loop printed in the note. |
| `replay.py` | Runs that loop, as printed and with either or both `if` lines deleted, on the Azure conversation trace of 2023, and prices each pass with Splitwise's H100 times and with our CPU times. Also the time to read the prompts, the memory formula, and the floors that the GPUs' peaks set. Writes `replay.json`, and the figure's `data.json` and `replayed.json`. |
| `putback.py`, `putback.json` | How many requests run at once in a full memory, and how often one is put back, with the block-by-block replay in `../memory-management/kvsim.py`. |
| `decode_bench.py`, `skinny.c`, `raw/` | Times of one pass of a 294M-parameter model on two CPU cores, five runs. |
| `summarize.py`, `cost_model.json` | Medians of those runs, the cost per cached token, and its fit. |
| `sim.py`, `results.json` | An earlier simulator with Poisson arrivals, kept for the old figure. The note no longer quotes it. |

    python3 replay.py --check            # small cases worked by hand, no download
    python3 replay.py WORK_DIR           # about 5 seconds; downloads two public files and checks their SHA-256
    python3 replay.py WORK_DIR --loop    # several minutes; the whole trace through serve.py itself
    python3 putback.py WORK_DIR          # about 10 seconds
    npm test -- ml/serving-systems/batching    # from notes/: the figure's port against serve.py

Everything in `replay.py` and `putback.py` is counted, so any machine gives the same output. Last run 30 December 2026, Python 3.13.
No GPU was used: the H100 times are medians from
[Splitwise's published table](https://github.com/Mutinifni/splitwise-sim/blob/main/data/perf_model.csv).
They hold for prompts of 512 tokens, and longer contexts are not priced. The runs count writing only. Under `prompts`, `replay.json` adds the
time to read each prompt, from the same table. No prompt was timed on the CPU.

The CPU times were taken in December 2026 on a KVM guest with 4 vCPUs of an Intel Xeon (Granite Rapids, AVX-512), cores 2 and 3
with nothing else on them, Linux 6.18, Python 3.13.18, NumPy 2.5.5 with OpenBLAS 0.3.34, GCC 13.3.0. The model has 24 layers,
width 1024, 16 query heads sharing one key-value head, FP32, random weights. Each of 32 batch sizes from 1 to 64 was timed with 64 cached
tokens per request on OpenBLAS and on `skinny.c`, and the faster counts. Each point is the median of five runs, each the median of 9 passes.
To repeat: build `skinny.c` as its header says, run `decode_bench.py` five times, then `summarize.py`.
