Experiments for "Memory in a Training Step"
(notes/content/ml/training-systems/distributed/memory-of-a-training-step.mdx)

Hardware and software: 4-vCPU Intel Xeon VM (AMX, AVX-512 BF16), no GPU,
15 GB RAM; Python 3.13.18, torch 2.15.0 (CPU build). Every number here is a
CPU measurement or a closed form. No GPU number is measured.

Run everything from this folder:

    sh run_all.sh

Byte counts are deterministic and need no lock. The two timing scripts run
under the shared lock (flock /tmp/dt-bench.lock) with OMP_NUM_THREADS=1.

Files

  model.py            GPT-2-style block (eager or SDPA attention, dropout) and
                      Llama-style block (RMSNorm variants, RoPE, GQA through
                      SDPA or repeat_kv, SwiGLU), every op labelled.
  savedrec.py         saved_tensors_hooks recorder; deduplicates by untyped
                      storage, splits parameters, autocast weight copies and
                      activations.
  saved_tensors.py    Saved bytes per op for nine block variants (b=2, s=512,
                      h=512, a=8, g=2, f=1792) checked against closed forms.
                      Writes saved-tensors.json.
  memtrack.py         TorchDispatchMode that registers every storage an op
                      creates, frees it through a weakref callback, and records
                      live bytes by category (parameters, optimizer state,
                      gradients, weight copies, activations, recomputed
                      activations, temporaries) after every op.
  ckpt.py             Checkpointing modes: none, full, selective (save every
                      matmul and attention output via
                      create_selective_checkpoint_contexts), selective-alt
                      (recompute every second matmul).
  timeline.py         One recorded training step (L=4, V=8192, h=512, autocast
                      BF16, FP32 params, Adam) for shapes short (b=1, s=256)
                      and long (b=4, s=1024) and modes none/selective/full,
                      plus Adam loop/foreach/fused. Writes timeline-raw.json
                      (every event), timeline-figure.json (140-point replay
                      loaded by the figure) and timeline-results.json.
  segments.py         Chen et al. segment checkpointing on a 16-layer pure-BF16
                      model, k in {0,1,2,4,8,16}; peak vs k*beta + (L/k)*alpha.
                      Writes segments.json.
  ckpt_bench.py       Step time and memory of none/selective-alt/selective/full
                      (L=8, b=2, s=1024), 5 interleaved repeats of 3 steps after
                      1 warm-up step. Locked. Writes ckpt-bench.json, log in
                      ckpt-bench.log.
  ckpt_phases.py      Forward/backward/optimizer time per mode. Locked. Writes
                      ckpt-phases.json.
  worked_example.py   Llama 3 8B per-GPU memory from the verified formulas (no
                      measurement). Log in worked-example.log.
  summarize.py        Collects everything into results.json.
