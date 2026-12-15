Experiments for notes/content/ml/training-systems/distributed/tensor-and-sequence-parallelism.mdx

Run from notes/:
  sh content/ml/training-systems/distributed/tensor-and-sequence-parallelism/run_all.sh

Each distributed script is launched with
  OMP_NUM_THREADS=1 python3 -m torch.distributed.run --nproc_per_node <t> <script> [args]
on the gloo backend (CPU). No timings are taken, so no lock is needed.

Files
  tp_lib.py        Sharded model (vocab-parallel embedding, GQA attention with RoPE,
                   GeLU MLP, vocab-parallel LM head and cross entropy), Megatron-style
                   autograd functions (f, g, g-bar, column linear with SP gather,
                   vocab-parallel CE), single-process reference, collective logger
                   (ring bytes and /proc/self/io wchar), saved-tensor byte counter.
  tp_check.py      One forward/backward in modes tp, sp, sp_save_gathered; compares
                   loss and every gradient with the reference; logs collectives.
                   Args: --kv, --dtype, --seed, --out.
  dtensor_check.py Same model built from nn modules and parallelized with
                   torch.distributed.tensor.parallel.parallelize_module (TP and SP
                   plans, loss_parallel); logs functional collectives.
  rng_check.py     Dropout under five seedings of the default and TP generators.
  ratio.py         Compute-to-communication ratio table from datasheet peak rates.
  summarize.py     Collects raw/*.json into results.json and asserts the unit counts.
  raw/             One JSON per run (tp-t<t>-kv<kv>-<seed|float32>.json, dtensor-t<t>.json,
                   rng-t4.json, ratio.json).

Environment: 4-vCPU Xeon VM, no GPU, Python 3.13.18, PyTorch 2.15.0 (CPU), gloo.
