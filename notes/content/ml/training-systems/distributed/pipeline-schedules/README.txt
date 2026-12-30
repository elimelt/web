Experiments for notes/content/ml/training-systems/distributed/pipeline-schedules.mdx

Eight torch.distributed.pipelining schedules (GPipe, 1F1B, ZB-H1 via
ScheduleInterleavedZeroBubble with one stage per rank, interleaved 1F1B,
looped BFS, interleaved zero bubble, ZB-V, DualPipeV) run on 4 CPU ranks
with one thread each, p = 4, m = 8, a 16-block pre-LayerNorm MLP model with
h = 256 and 256 tokens per microbatch.

Hardware: 4-vCPU Xeon VM, no GPU, shared with other jobs.
Software: Python 3.13.18, PyTorch 2.15.0 (Gloo backend).
CPU timings are not GPU timings; see the note.

Files
  pp_bench.py     torchrun script. Builds the stages, records every F, I, W
                  and B action, P2P waits, sent bytes and saved-for-backward
                  bytes per rank. --check compares float64 gradients with a
                  single-process run.
  split_cost.py   stage_backward against stage_backward_input +
                  stage_backward_weight on one stage, one thread.
  pp_sim.py       list-schedule replay of an action list and the closed forms.
  analyze.py      raw/ -> results.json (every number in the note) and
                  timelines.json (the figure's data, one recorded step per
                  schedule). Also corrects torch 2.15's Schedule1F1B action
                  list, which numbers the last rank's forwards from 1.
  rule.py         the pipeline as a rule (which job a free GPU prefers, how
                  many microbatches it may hold): no torch, no timing.
                  Writes rule.json, the reference for the figure's model.
  split_linear.py a linear layer whose backward pass gives the input gradient
                  at once and the weight gradient later; tested by
                  test_split_linear.py (PyTorch 2.16.0).
  run_all.sh      reproduces everything; timed runs hold /tmp/dt-bench.lock.
  raw/            run-<schedule>-m<m>[-head<layout>].json, check-*.json,
                  split-cost.json and the logs.

Reproduce, from notes/:
  sh content/ml/training-systems/distributed/pipeline-schedules/run_all.sh
