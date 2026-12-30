# What to drop when the cache is full: scripts

Replays of public request traces through a cache of fixed size, under different eviction rules. Counts only: no GPU and no timing.

| File | What it does |
| --- | --- |
| `evicting_cache.py` | The cache the note prints. It extends `prefix_cache.py` from the prefix caching note. |
| `replay.py` | Loads a trace and replays it under any rule (Numba). |
| `measure.py` | `why`, `rules`, `hints` and `conversation`: every share in the note, into `results/`, and the data of the hint figure. |
| `slices.py` | The game: random quarter hours, LRU against an exhaustive search. `write 1272` makes the figure's data. |
| `lifetimes.py` | What a five minute and a one hour lifetime would cost at an API's prices. |
| `test_eviction.py` | LRU against stack distances, the best rule against exhaustive search, the printed cache and the fading counts against slow references. |

```sh
pip install numpy numba
export TRACE_DIR=where/the/traces/may/go   # downloads about 300 MB the first time
export TRACE_PICKLES=a/folder              # optional, keeps parsed traces
python3 test_eviction.py
python3 slices.py && python3 slices.py write 1272
python3 measure.py
python3 lifetimes.py
```

The traces are read by `../prefix-caching-experiments/traces.py`, which checks their SHA-256. Everything together takes about ten minutes on one core and 1.5 GB of memory.

Run on 29 and 30 December 2026 on a cloud VM with 4 CPUs, Python 3.13.18, NumPy 2.5.5, Numba 0.68.1.
