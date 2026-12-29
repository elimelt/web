# What a Llama-style model computes: scripts

- `llama.py`: the program on the page. Needs NumPy.
- `stories.py`: loads stories260K (Karpathy) from the prefix caching note's folder as a config and named weights.
- `test_llama.py`: checks the program against llama2.c's text (`llama2c_output.json`), against itself without a cache, and against `LlamaForCausalLM` on random weights. The last part needs torch and transformers and is skipped without them.
- `costs.py`: every parameter count, size and time in the note. `python3 costs.py > results.txt`. With `--json` it writes the cases that the figure's test reads: `python3 costs.py --json > ../../../../src/figures/ml/serving-systems/transformers/config-file/reference.json`.

`llama2c_output.json` was written by `run.c` of github.com/karpathy/llama2.c (sha256 in the file) with the original 32-bit stories260K weights, `-t 0 -n 256`.

Run on 29 December 2026 on a 4-core Linux machine, Python 3 with NumPy 2.5.5, torch 2.16.0 (CPU) and transformers 4.46.0. No timings and no GPU.
