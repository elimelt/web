Experiments for "Memory in a Training Step"
(notes/content/ml/training-systems/distributed/memory-of-a-training-step.mdx)

Hardware and software: 4-vCPU Intel Xeon VM (AMX, AVX-512 BF16), no GPU,
15 GB RAM; Python 3.13.18, torch 2.15.0 (CPU build). Every number here is a
CPU measurement or a closed form. No GPU number is measured. The files under
"Added on 29 December 2026" ran with torch 2.16.0 on the same kind of machine;
segments.py and saved_tensors.py were run again there and gave the same bytes.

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

Added on 29 December 2026 (counts only)

  batches.py          The recorded step of timeline.py at eight batch sizes of
                      64-token sequences and with Adam's three implementations.
                      Writes batches.json, which the note's first figure loads
                      (foreach and fused only).
  crossover.py        The token count at which the peak moves from the update to
                      the start of the backward pass, checked against
                      batches.json. For the small model 682 with
                      foreach=True, a GPU's default, as in the note, and 417
                      with Adam's loop; 4,633 for Llama 3 8B. The 259 and 5,191 of
                      worked_example.py are something else: from there on,
                      each layer's backward frees more than its gradients take.
  what_is_saved.py    The listing printed in the note; its output is
                      what_is_saved.txt. check_what_is_saved.py compares it with
                      the closed forms of saved_tensors.py. The rotary tables
                      are left out, since all layers share them, so a Llama
                      block has 41.08 bytes per token and hidden unit here and
                      41.33 in saved-tensors.json.
  placements.py       Peak of the 16-layer model for 40 placements of cuts.
                      Writes placements.json. The rule it checks is behind
                      the note's 80- and 32-layer numbers.
  cuts_by_depth.py    Best cuts against one saved input per layer, by depth,
                      without the loss and with all of it.
