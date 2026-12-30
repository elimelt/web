Scripts for "Which server gets the prompt"

Simulated servers replay the two real hours of the Mooncake FAST'25 traces.

  routing.py        the rule printed in the note, and a server with an LRU cache, in plain Python
  replay.py         the same and the other rules in numba, about 12 ms for an hour
  measure.py        every number in the text and tables; writes results.json (a minute)
  figure_data.py    records what the three figures draw, into src/figures/ml/serving-systems/cache-aware-routing/
  test_routing.py   both versions choose the same server for every prompt; other checks

  pip install numpy numba
  export TRACE_DIR=traces     # the trace files, downloaded and checked on first use
  python measure.py && python figure_data.py && python test_routing.py

The traces are read by ../prefix-caching-experiments/traces.py.

Published arrival times are multiples of 3 s, with about ten prompts at each. replay.trace moves each prompt to a
random moment within its 3 s, in the same order (seed 1). results.json has the waits for ten seeds and for the times as
published. A router that works from reports sees each server as it was at the last multiple of the interval.
All results are counts and simulated times, so the machine doesn't matter.

Run on 30 December 2026 with Python 3.13.18, numpy 2.5.5 and numba 0.68.1 on Linux.
