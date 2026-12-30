# Experiments of the graph neural networks note

Everything but `attention.py` (PyTorch) is NumPy and SciPy on Cora with the Planetoid split. The top of `gcn_cora.py` says how to
download the eight data files; `edges.py topics` also needs `cora.content` (address in its docstring).

| File | What it does |
| --- | --- |
| `gcn_layer.py` | the code printed in the note; run it to check it (add `--data` to check it on Cora) |
| `gcn_cora.py` | the GCN, its training and the data; `main`, `depth`, `depth-full` and `sgc` write `results_*.json` |
| `attention.py` | a graph attention network on Cora's links and on shuffled ones; `--check` tests the layer |
| `edges.py` | the note's other measurements, one `results_edges_*.json` each |

Where the note's numbers are:

- ledgers: `results_edges_ledger.json` (weights of seed 15), computed in the page and tested in `src/figures/`
- 303 and 43 of 1,000, and the 20 runs of papers 1837 and 1834: `results_edges_papers.json`
- words only, GCN, shuffled links, the plot: `results_edges_curve.json`, rule `long`
- links only: `results_edges_votes.json`; a separate matrix for a paper's own row: `results_edges_apart.json`
- the attention network: `results_attention.json`
- why the plot's green line dips, chance, and the 21 links between labelled papers: `results_edges_mixtures.json`
- layers: `results_edges_reach.json`, `results_edges_depth.json`, `results_sgc.json` ("sums only", which trains
  its classifier for 100 steps, too few after hundreds of rounds: the 71% after 256 is in `results_edges_rounds.json`)
- eight layers for 1,000 epochs: `results_edges_eight.json`
- 81.6%, 55.6% and 18.8% with the paper's stopping rule: `results_main.json`
- 0.41 and 0.14: paper 2378 and its neighbours 1018 and 2001 in `gcn_cora_figure.json`

`gcn_cora_figure.json` fed the note's first figure and is kept for that.

Run on a shared 4-vCPU Intel Xeon under Linux 6.18 with Python 3.13.18, NumPy 2.5.5 and SciPy 1.18.1:
`gcn_cora.py` on 22 December 2026, `edges.py` on 29 and 30 December 2026,
`attention.py` on 30 December 2026. Nothing here is a timing.
