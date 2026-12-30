Loading K,V against computing them

Python 3, torch (CPU), numpy; numba for the trace replay; pytest for the test.

peak.py          How fast a GPU at its peak could make K,V, by the work on the parameters
                 and with attention's; checks the numbers of "What peak speeds
                 leave out", and how long the drive in the last paragraph lasts
model.py         A Llama-shaped model with random weights on one CPU thread
meet.py          Fills one prompt's K,V from both ends: computed from the front, loaded
                 from the back
test_meet.py     Both ends together give the same K,V, and the same next output, as
                 computing everything: python -m pytest -q
measure.py       Every timing of the note, about six minutes on an idle machine; writes
                 results.json. Needs 2 GiB in --dir, on the disk to test. --only disk or
                 --only race does one part and keeps the other
figure_data.py   Cuts results.json down to the data of the figures
ssd_writes.py    What an SSD behind host memory would be asked to write, counted on two
                 hours of the Qwen-Bailian traces; writes ssd_writes.json. Uses
                 ../prefix-caching-experiments/traces.py; set TRACE_DIR to where the
                 traces are, or they are downloaded

results.json was made on a 4-core cloud virtual machine (Intel Xeon, 2.30 GHz, 15 GB of
memory, virtio disk), Linux 6.18, Python 3.13, torch 2.16.0, NumPy 2.5.5, one thread, with
nothing else running: the disk on 29 December 2026 at 03:05 UTC, the race on 30 December at
02:40. It holds the lowest, median and highest of 5 runs.
