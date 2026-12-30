Experiments for notes/content/ml/training-systems/distributed/data-parallelism.mdx

Hardware: 4-vCPU Intel Xeon VM at 2.10 GHz, no GPU, 15 GB RAM, shared with
other jobs. Python 3.13.18, torch 2.15.0 (CPU, gloo backend). Every script
runs as 4 processes (torch.distributed.run --nproc_per_node 4), one per rank,
with OMP_NUM_THREADS=1. Timed scripts run under flock /tmp/dt-bench.lock so
that no other benchmark on the machine runs at the same time; unrelated jobs
still ran, which is why each timing script interleaves its configurations.

Run everything from notes/:  sh content/ml/training-systems/distributed/data-parallelism/run_all.sh

Scripts
  ddp_common.py         the 12-block MLP stack (25.5 M parameters, 76 tensors), clock, byte counter
  equivalence.py        DDP gradient vs single-process large-batch gradient: exactness, BatchNorm,
                        dropout masks, token-loss normalization, DistributedSampler   -> runs/equivalence.json
  accum_bytes.py        bytes and AllReduce calls per optimizer step with and without no_sync  -> runs/accum.json
  compress_train.py     small causal transformer on the notes corpus, 400 Adam steps, one comm hook
                        (allreduce, fp16, bf16, psgd1, psgd4, psgd1_noef), per-step loss, bytes and
                        gradient norms                                                  -> runs/train-<hook>-s<seed>.json
  allreduce_sweep.py    gloo AllReduce time from 4 KiB to 64 MiB (timed)                -> runs/sweep.json
  bucket_timing.py      per-parameter gradient-ready times and per-bucket AllReduce launch/finish for
                        bucket_cap_mb 0.25, 1, 5, 25, 100, the default and DDP_SET_LAST_BUCKET_CAP=1, plus
                        local (no DDP) and communication-only steps; 12 rounds per launch with the order
                        of configurations shuffled each round (timed)                   -> runs/timing-s<seed>.r<rank>.json.gz
  find_unused_cost.py   forward time and bytes with find_unused_parameters False/True (timed) -> runs/find_unused.json
  summarize.py          bucket layouts checked against the source's assignment rule, timing summary,
                        alpha-beta fit, and the figure's replay.json                    -> results-timing.json
  summarize_compress.py losses and bytes per hook over seeds, B_simple estimate         -> results-compress.json
  combine.py            headline numbers of all of the above                            -> results.json
  run_counts.sh, run_timing.sh, run_all.sh

Added 29 December 2026 (torch 2.16.0, counts and gradients only, no timing)
  mini_ddp.py           the listings printed in the note
  mini_ddp_check.py     those listings against one process, the thousand-step bit comparison, and the
                        six changes of the note's guessing list                         -> results-mini.json
  message_units.py      the message figure's data.json, from runs/timing-s1.r0.json.gz
  bucket_list_check.py  the messages DDP builds from bucket_cap_mb_list
  unused_check.py       what DDP does when all processes, or only one, skip a layer
  tokens_to_hide.py     thresholds of the note's last two sections

Timing statistics: for each launch (seed) the median over the 12 recorded
steps of rank 0 (after the first iteration and 2 warm-up rounds); the
summaries report the mean of the three per-launch medians and the smallest
and largest of them. The bucket layout check covers every rank and every
iteration after the first.

The note's first figure (quartz-site/plugins/mdx/src/components/ddp-buckets/, no longer shown) uses rank 0
of launch 1, the recorded step whose backward time is the median for each
configuration: the 100 MiB step's gradient-ready times drive its queue model,
and the step with the same bucket layout is drawn beside the model.
