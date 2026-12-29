Loading K,V against computing them

Python 3, torch (CPU), numpy; numba for the trace replay; pytest for the test.

model.py         A Llama-shaped model with random weights on one CPU thread
meet.py          Fills one prompt's K,V from both ends: computed from the front, loaded
                 from the back
test_meet.py     Both ends together give the same K,V, and the same next output, as
                 computing everything: python -m pytest -q
measure.py       Every timing of the note, about six minutes on an idle machine; writes
                 results.json. Needs 2 GiB in --dir, on the disk to test
figure_data.py   Cuts results.json down to the data of the figures
ssd_writes.py    What an SSD behind host memory would be asked to write, counted on the
                 Qwen-Bailian traces; writes ssd_writes.json. Uses
                 ../prefix-caching-experiments/traces.py; set TRACE_DIR to where the
                 traces are, or they are downloaded

results.json was made on 29 December 2026 at 03:05 UTC on a 4-core cloud virtual machine
(Intel Xeon, 2.30 GHz, 15 GB of memory, virtio disk), Linux 6.18, Python 3.13, torch 2.16.0,
NumPy 2.5.5, one thread, started once the processors were idle and with nothing else running.
It holds the lowest, median and highest of 5 runs (3 for the race). In the race, "redo" lets
the model compute a piece that is still being loaded, and "claim" doesn't. With pieces of
128 tokens the two came out alike, and the page shows "redo".
