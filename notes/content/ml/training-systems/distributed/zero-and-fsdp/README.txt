Experiments for notes/content/ml/training-systems/distributed/zero-and-fsdp.mdx

Hardware and software: a 4-vCPU Intel Xeon cloud VM with no GPU, shared with
other jobs; Python 3.13.18, gloo over loopback TCP. The traces were recorded
again on 29 December 2026 with PyTorch 2.16.0 (CPU); events and bytes equal
those of 2.15.0. The timing runs are from December 2026 with PyTorch 2.15.0.

Files
  fsdp_trace.py    records one FSDP2 training step per rank (collectives with
                   bytes sent, copy-out, reshard, compute, parameter memory
                   after every event) for a reshard_after_forward / prefetch
                   setting, two ways to wrap the model, HSDP on a 2x2 mesh, or BF16 mixed precision
  shard_units.py   the listing printed in the note; fsdp_trace.py --units split
                   trains with it and checks it against one process
  token_limits.py  the note's token limits, network delays and Llama 3 sizes
  fsdp_overlap.py  times synchronous and asynchronous (unshard_async_op)
                   prefetching on an 8-block model
  summarize.py     checks the traces (same events and memory on every rank,
                   peaks equal to the closed forms, bytes equal to the ring
                   formulas plus a per-message header) and writes
                   results.json and replay.json
  run_all.sh       reruns everything from notes/
  runs/            raw outputs: trace-*.json (all four ranks) and
                   overlap-<mode>-seed<s>.json
  results.json     summary used by the note
  replay.json      rank 0's events for six configurations, imported by the
                   note's former figure, fsdp-replay (quartz-site/plugins/mdx/src/components/
                   fsdp-replay) and checked by test/fsdp-replay.test.mjs

Reproduce (from notes/):
  bash content/ml/training-systems/distributed/zero-and-fsdp/run_all.sh

Trace runs only count events and bytes and need no lock. Timing runs hold
/tmp/dt-bench.lock with OMP_NUM_THREADS=1 and one process per rank; their step
times varied 2.0 to 4.3 s across launches with machine load.

The note's figure (notes/src/figures/ml/training-systems/distributed/
zero-and-fsdp/timetable) is a simulation. Its test compares it with a second
simulator and with the traces in runs/.
