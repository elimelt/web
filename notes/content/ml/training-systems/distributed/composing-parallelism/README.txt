Experiments for notes/content/ml/training-systems/distributed/composing-parallelism.mdx

Environment: 4-vCPU Xeon VM, no GPU, 15 GB RAM, Python 3.13.18,
torch 2.15.0 (CPU build, gloo backend), shared with other jobs. Every timed or
multi-process run takes /tmp/dt-bench.lock and sets OMP_NUM_THREADS=1, one
process per rank. Nothing in this folder reports a timing as a result: the
measurements are byte counts, tensor sizes, collective counts and losses.

Files
  planner.py         the per-GPU memory and step-time model (pure Python, no
                     torch). `python3 planner.py` prints the published configs.
  tiny_llama.py      the 4-layer Llama-style model the measurements train
                     (2,623,744 parameters, GQA, SwiGLU, RMSNorm).
  measure_mesh.py    trains tiny_llama on 4 gloo processes in one of two
                     2-D meshes and records, per rank: parameter, gradient and
                     optimizer bytes of the local shards; bytes saved for
                     backward per layer (saved-tensor hooks); every c10d and
                     functional collective by mesh axis (TorchDispatchMode);
                     bytes the process wrote to sockets (/proc/self/io wchar);
                     losses against a single-process reference.
                       tp2_fsdp2: DeviceMesh ("dp", "tp") = (2, 2);
                         parallelize_module (Megatron-style TP with sequence
                         parallelism, loss_parallel) then fully_shard on "dp".
                       pp2_dp2: DeviceMesh ("pp", "dp") = (2, 2);
                         two PipelineStages under Schedule1F1B, each stage
                         fully_shard on "dp" with reshard_after_forward=False.
  mesh_layout.py     builds a 64-rank DeviceMesh with a fake process group and
                     compares its groups with Megatron-LM's documented rank
                     formula for the order tp-cp-dp-pp.
  compare.py         compares the runs with planner.py and evaluates the
                     published configurations; writes results.json.
  test_planner.py    checks planner.py against references that share none of
                     its formulas: counted messages, a simulated pipeline, rings
                     built hop by hop, a time line of layers, and the tensors
                     that attention over gathered keys and values saves.
  divisions.py       every modelled number in the note; writes divisions.json.
  make_fixtures.py   writes planner-fixtures.json, the grid the browser
                     figure's TypeScript port is tested against
                     (src/figures/ml/training-systems/distributed/
                     composing-parallelism/divide-cluster/planner.test.ts).
  run_all.sh         runs everything below in order.
  runs/              raw JSON from each run.
  results.json       the numbers quoted in the note.

Commands (from notes/)
  sh content/ml/training-systems/distributed/composing-parallelism/run_all.sh

which runs, inside this folder,
  python3 mesh_layout.py --out runs/mesh-layout.json
  flock /tmp/dt-bench.lock python3 -m torch.distributed.run --nproc_per_node 4 \
      measure_mesh.py --config tp2_fsdp2 --micro 2 --out runs/tp2_fsdp2.json
  flock /tmp/dt-bench.lock python3 -m torch.distributed.run --nproc_per_node 4 \
      measure_mesh.py --config pp2_dp2 --micro 4 --out runs/pp2_dp2.json
  python3 compare.py
  python3 test_planner.py
  python3 divisions.py
  python3 make_fixtures.py

29 December 2026: planner.py was corrected, and results.json, divisions.json
and the fixtures were written again from it. The recordings in runs/ are the
old ones, of torch 2.15.0, and agree with the corrected model as before.
  1. Megatron-LM's sequence parallelism sends 10 messages per layer, not 8 (14
     with full recomputation, not 12): the saved slice is gathered again.
  2. Data-parallel traffic is hidden pass by pass, not all under the backward.
  3. Weights and gradients move layer by layer, so the fixed delay is paid per
     layer, not once per step.
  4. A group with k members in a machine has k network adapters, not one.
  5. With fewer microbatches than stages the pipeline waits far longer than
     (p - 1) / (v m).
  6. Later stages of an interleaved pipeline hold more microbatches than the
     old formula gave, and none holds more than there are.
  7. ZeRO-2 gathers the weights once per step, not once per microbatch.
After a review on the same day, three more:
  8. Gradients of the Llama runs take 4 bytes per parameter, not 2: the report
     says that they are summed over microbatches in FP32.
  9. The keys and values that context parallelism gathers are saved whole until
     the backward pass, not only the GPU's own share.
 10. A pipeline's link is NVLink only if the whole pipeline is in one machine.
Items 8 and 9 raise the memory of Llama's long-sequence division from 59 to
73 GB. No recording in runs/ covers them: test_planner.py checks 9 against the
tensors that PyTorch's attention saves, and 8 is taken from the report.

Defaults: 3 optimizer steps, 8 sequences of 64 tokens per step, Adam lr 1e-3,
FP32 throughout. Steady-state numbers are taken from steps 2 and 3 (step 1 of
the pipeline run also carries shape-exchange messages). run_all.sh took about
5 minutes of wall time, most of it waiting for the lock.
