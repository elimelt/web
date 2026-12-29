# Where a hybrid model can resume, and which states to save

| File | What it does |
| --- | --- |
| `lookup.py` | the listing in the note |
| `test_lookup.py` | compares it with brute force on 200,000 random caches; `--write` records 400 answers for the test of the figure's copy |
| `replay.py` | replays the traces under each rule for saving states, with unlimited and with shared memory; writes `results.json` |
| `state_size.py` | the size of one Qwen3.5-9B state in bytes and in tokens of K,V, from its config |

```sh
python test_lookup.py --write
python state_size.py
TRACE_DIR=<folder with the traces> python replay.py    # about 5 minutes on one core, under 1.5 GB
```

Without `TRACE_DIR` the traces are downloaded and checked by `../prefix-caching-experiments/traces.py`.

Run on 29 December 2026 on a 4-core cloud machine, Python 3 with numpy and numba. Results are counts and don't depend on the machine.

What the replay leaves out: answers (the traces have none), requests running at the same time, and any eviction rule but least
recently used. A state of Qwen3.5-9B counts as 1,572 tokens of K,V.
