Scripts and results behind the prefix caching note.

prefix_cache.py       the cache printed in the note
test_prefix_cache.py  runs it against a real model, and counts how often a
                      wrong name changes the next token and the next 20
time_page_model.ts    the recorded cold and cached times (node, not python)
reference.py          reference output of the page's model
pack_model.py         packs that model's weights for the page
traces.py             downloads, checks and loads the seven traces (320 MB)
measure_traces.py     traces/<name>.json: share reused by LRU caches of 8 GiB
                      to 8 TiB, in first and later messages, the time
                      between messages, and what stored answers would add
reuse_window.py       the last figure: time since each token's last use, how
                      long a block lasts at each size, and both checked
                      against the replay (traces/reuse-window.json)
figure_traffic.py     data of an earlier figure, no longer on the page

Run with python3 <script>. Needs NumPy and Numba (here Python 3.13, NumPy
2.5.5, Numba 0.68.1). TRACE_DIR says where the traces are kept.

All but time_page_model.ts count or replay, so any machine gives the same
numbers. The times are medians of 21 runs in Node 22.24 on a 4-core cloud
machine without a GPU, with nothing else running.

The 1% for Llama-3-8B is arithmetic, not a measurement. One token through 8
billion weights is about 16 GFLOP. Attending to 400 earlier tokens is
400 x 4,096 x 2 (scores and values) x 2 (multiply, add) x 32 layers = 0.2 GFLOP.

28 to 30 December 2026.
