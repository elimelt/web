Scripts and results behind the prefix caching note.

prefix_cache.py       the cache printed in the note
test_prefix_cache.py  runs it against a real model, and counts how often a
                      wrong name changes the next token
reference.py          reference output of the page's model
pack_model.py         packs that model's weights for the page
traces.py             downloads, checks and loads the seven traces (320 MB)
measure_traces.py     traces/<name>.json: share reused by LRU caches of 8 GiB
                      to 8 TiB, in first and later messages, and the time
                      between messages
reuse_window.py       the last figure: time since each token's last use, how
                      long a block lasts at each size, and both checked
                      against the replay (traces/reuse-window.json)
figure_traffic.py     data of an earlier figure, no longer on the page

Run with python3 <script>. Needs NumPy and Numba (here Python 3.13, NumPy
2.5.5, Numba 0.68.1). TRACE_DIR says where the traces are kept.

All of these count or replay. None is a timing, so any machine gives the same
numbers. The cold and cached times in the note come from the page itself: the
median of 5 runs in headless Chromium on a cloud machine without a GPU.

28 and 29 December 2026.
