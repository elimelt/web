# Experiments for "Neural Networks from Scratch"

Run each from this folder with Python 3.13, NumPy 2.5.5 and scikit-learn (1.10.0 for the runs of 29 December, 1.9.1 for the earlier ones), on one core:
`python <script>.py > results/<script>.txt`.

| Script | What it does |
| --- | --- |
| `network.py` | The listing at the top of the note, with its mistake (no ReLU mask on `d1`). |
| `mistakes.py` | Puts the mask back and plants one mistake at a time, by replacing lines of `network.py`. |
| `train_broken.py` | Trains the right version and each mistake on the digits, ten seeds. Writes `results/train_broken.json` and the figure's `runs.json`. The right version has to end where the first row of `train.py` ended. About 10 seconds. |
| `check.py` | The gradient check in the note, on every mistake, in 64 and 32 bits and at several `h`, and on a mistake that `loss` shares. Writes the figure's `net.json` and the reference its model is tested against. |
| `alignment.py` | The cosine between the wrong and the right derivatives of the first layer while training with a mistake, ten seeds. About 10 seconds. |
| `depth_signal.py` | What came in and the blame at each layer of a 30-layer network before training. |
| `depth_init.py` | Trains those 30-layer networks (30 ReLU layers of 128 units, rate 0.02, batch 32, 20 passes, seeds 0 to 4). |
| `train.py`, `mlp.py` | Plain and momentum descent on digits, and the iris network. |
| `export_figure.py` | The iris network of the first figure: `python export_figure.py 134 129 55 51 0 100`. |
| `gradcheck.py` | An earlier check on random inputs. The note no longer quotes it. |

`train_broken.py` and `depth_signal.py` were run on 29 December 2026, `check.py` and `alignment.py` on 30 December, on a shared 4-vCPU Intel Xeon (KVM). The others were run by 22 December 2026.
No timing is printed in the note.
