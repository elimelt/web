Experiments for notes/content/ml/training-systems/distributed/context-parallelism.mdx

cp_attention.py      ring attention (forward and backward), DeepSpeed-Ulysses and the
                     all-gather-KV variant, with byte accounting for every collective
cp_measure.py        4 gloo processes: outputs and gradients against single-process
                     attention, received bytes against the closed forms, score entries
                     per rank and per ring step (contiguous, zigzag, striped,
                     per-document zigzag; causal and document masks)
cp_work.py           closed forms for causal work per rank (N = 2..16) and the work
                     imbalance of each layout, for a gather and two kinds of ring,
                     on real documents (the Markdown files under
                     notes/content at commit dc2da9f, one byte per token)
cp_timing.py         wall time of a tiled causal ring forward under three layouts
                     (run under /tmp/dt-bench.lock)
cp_deals.py          who computes what when a 64-token sequence is dealt to 4 GPUs:
                     all 105 pairings, four deals with two documents (the reference
                     for the note's figures), and the arithmetic for Llama 3 405B,
                     Ulysses past the key heads and the torchtitan run
cp_figure_fixture.py NumPy reference for the RingAttention figure of the note's
                     first version
cp_summarize.py      collects raw/*.json into results.json
run_all.sh           runs everything (about 3 minutes, 1.5 of them under the lock)

Hardware: 4-vCPU Xeon VM shared with other jobs, no GPU. Python 3.13.18,
NumPy, torch 2.15.0 (CPU, gloo) for the timing. cp_measure.py was rerun with
torch 2.16.0: the same errors, bytes and counts. One process per rank,
OMP_NUM_THREADS=1.
