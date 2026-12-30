# Experiments for "Modeling, Architecture, and Data"

| File | What it does |
| --- | --- |
| `equal_loss.py` | sizes, tokens and FLOPs that reach the same predicted loss, by brute force. Writes `equal_loss.json`, which the figure's own code is tested against |
| `fit_uncertainty.py` | refits the loss surface to the 240 published runs and to 1,000 resamples of them. Writes `fit_uncertainty.json` |
| `learning_curves.py` | trains the networks (convolutions and pooling, convolutions only, fully connected, and one fully connected with four times the weights, plain digits only) on 100 to 50,000 digits, with and without shuffled pixels; one with average pooling at 1,000 digits only. Appends to `learning_curves.jsonl`, one line a run |
| `summarize.py` | means, ranges and the sideways readings. Writes `learning_curves.json`, which the figure draws |

    pip install numpy scipy torch
    python equal_loss.py > equal_loss.json
    python fit_uncertainty.py svg_extracted_data.csv > fit_uncertainty.json
    python learning_curves.py --data MNIST_DIR --out learning_curves.jsonl
    python summarize.py learning_curves.jsonl > learning_curves.json

- `svg_extracted_data.csv` is `data/svg_extracted_data.csv` of https://github.com/epoch-research/analyzing-chinchilla.
- `MNIST_DIR` holds the four original MNIST files, for example from https://ossci-datasets.s3.amazonaws.com/mnist/.
- Run on 29 and 30 December 2026 with Python 3.13, NumPy 2.5.5, SciPy 1.18.1 and PyTorch 2.16.0 on a shared 4-core cloud machine without a GPU. The 660
  training runs take about three hours on one core. Nothing here is a timing.
- The fully connected network picks the highest of the three learning rates at 300 to 3,000 digits. A rate of 0.03 (20 more runs, not stored) was worse at every
  size tried: 12.3% against 9.5% at 1,000.
