# Request scheduling for LLM serving: scripts and results

Everything is a simulation of one server. Pass times are the medians of Splitwise's published runs of Llama-2-70B on
four H100s (`cost_model.json`); requests are the Azure conversation trace of 2023.

| File | What it does |
| --- | --- |
| `waits.py`, `waits.json` | Every number the note gives for a loaded server: order, limits, pieces, dearer passes, 256 seats. One replay of 50 minutes. `waits.py check` compares its event loop with `sim.py`. |
| `sim.py` | The first simulator, one pass at a time, in plain Python. `look_back` is what a later piece of a prompt pays for the tokens read before it. |
| `chunk_cuts.py` | Schedules of the ten requests in the first figure, a third event loop. Writes the figure's `schedules.json`. |
| `measure.py`, `results.json` | Downloads and checks the data. Its own results are an older comparison in ten-minute windows, in which later pieces paid nothing extra. The note no longer uses them. |
| `fixture.py` | Test data for a figure this note no longer shows. |

Run from `notes/`:

```sh
python3 content/systems/scheduling/5-ml-and-serving/request-scheduling-for-llm-serving/waits.py check   # 20 s
python3 content/systems/scheduling/5-ml-and-serving/request-scheduling-for-llm-serving/waits.py         # 20 s
npm test -- systems/scheduling/5-ml-and-serving/request-scheduling-for-llm-serving
```

`waits.json` was written on 2026-12-30 with Python 3.13.18, numpy 2.5.5 and numba 0.68.1, on a shared cloud VM with 4 CPUs. The simulation has no random
part except the guessed lengths, which are seeded, so the machine affects only how long it takes.
