Experiments for notes/content/ml/training-systems/distributed/zero-and-fsdp.mdx

Hardware and software: a 4-vCPU Intel Xeon cloud VM with no GPU, shared with
other jobs; Python 3.13.18, PyTorch 2.15.0 (CPU), gloo over loopback TCP.

Files
  fsdp_trace.py    records one FSDP2 training step per rank (collectives with
                   bytes sent, copy-out, reshard, compute, parameter memory
                   after every event) for a reshard_after_forward / prefetch
                   setting, HSDP on a 2x2 mesh, or BF16 mixed precision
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
  replay.json      rank 0's events for the six configurations, imported by the
                   fsdp-replay figure (quartz-site/plugins/mdx/src/components/
                   fsdp-replay) and checked by test/fsdp-replay.test.mjs

Reproduce (from notes/):
  bash content/ml/training-systems/distributed/zero-and-fsdp/run_all.sh

Trace runs only count events and bytes and need no lock. Timing runs hold
/tmp/dt-bench.lock with OMP_NUM_THREADS=1 and one process per rank; their step
times varied 2.0 to 4.3 s across launches with machine load.
