# What a Llama-style model computes and what it costs: scripts

- `llama.py`: the program on the page. Needs NumPy.
  It reads configs like the one on the page. The published weights of Llama 3 are bfloat16 and have to be converted to float32 for it, text has to go through the model's tokenizer, a config with `rope_scaling` (Llama 3.1) needs a step that is missing here, and configs written by newer versions of transformers keep `rope_theta` inside `rope_parameters`.
- `stories.py`: loads stories260K (Karpathy) from the prefix caching note's folder as a config and named weights.
- `test_llama.py`: checks the program against llama2.c's text (`llama2c_output.json`), against itself without a cache, and against `LlamaForCausalLM` on random weights. The last part needs torch and transformers and is skipped without them. Its output is in `test_results.txt`.
- `costs.py`: every parameter count, size and time in the note. `python3 costs.py > results.txt`. With `--json` it writes the cases that the figure's test reads: `python3 costs.py --json > ../../../../src/figures/ml/serving-systems/transformers/config-file/reference.json`.

`llama2c_output.json` was written by `run.c` of github.com/karpathy/llama2.c (sha256 in the file) with the original 32-bit stories260K weights, `-t 0 -n 256`.

Run on 29 December 2026 on a 4-core Linux machine, Python 3 with NumPy 2.5.5, torch 2.16.0 (CPU) and transformers 4.46.0. No timings and no GPU.
