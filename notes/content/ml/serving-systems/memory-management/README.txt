Experiments of the note on memory management in LLM serving.
Run everything from notes/ with Python 3.10 or later. Standard library only.

  python3 content/ml/serving-systems/memory-management/measure.py
      downloads the Azure traces of 2023 (checked by hash) into
      work/notebook-data/ and writes results.json and slices.json
  python3 content/ml/serving-systems/memory-management/measure_promises.py
      needs the conversation trace from measure.py. Writes promises.json,
      which holds every number in the note, and the data of its figure
  python3 content/ml/serving-systems/memory-management/test_promises.py
      checks promises.py and blocks.py against slower or older simulators

promises.py  fixed promises and exact lengths, each in one piece (first fit)
blocks.py    the listing printed in the note
kvsim.py     whole context, doubling and blocks

Counts, not timings: the simulations give the same result on any machine.
promises.json was made on 30 December 2026 on a shared cloud machine with
4 cores and no GPU; its first lines name the Python version.
