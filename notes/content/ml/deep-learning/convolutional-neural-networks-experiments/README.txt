# Experiments behind the convolutional networks note

| File | What it does |
| --- | --- |
| `last_layer.py` | trains the page's network and seven variants, three seeds each, and scores them on moved digits; `--merge` prints the table |
| `figure_data.py` | packs the page's network for the browser, trains its last layer again on moved digits, and records both networks' answers for ten digits at every place |
| `wider_frame.py` | the averaging network on digits with a wide blank margin: what is left to the edge, and what to pooling? Averages all 17 x 17 cells, the 49 over the original frame, or those 49 moved with the digit. Writes `wider_frame_seed*.json` |
| `wider_full.py` | the network without convolution with nine times the weights, or four times the training, on moved digits. Writes `wider_full.json` |
| `residual.py`, `test_residual.py` | the block printed in the note, and what the note says of it |

```sh
python last_layer.py --data mnist.npz --seed 0 --save NETS   # then --seed 1 and 2
python last_layer.py --merge
python figure_data.py --data mnist.npz                       # writes into src/figures
python wider_frame.py --data mnist.npz --nets NETS --seed 0  # then 1 and 2
python wider_full.py --data mnist.npz
python test_residual.py
```

`mnist.npz` is Keras's copy, 11,490,434 bytes, SHA-256
`731c5ac602752760c8e48fbffcf8c3b850d9dc2a2aedcf2cc48468fc17b673d1`, from
<https://storage.googleapis.com/tensorflow/tf-keras-datasets/mnist.npz>.
Run on 29 and 30 December 2026 on a cloud machine with 4 shared CPUs, one thread per
run: Python 3.13, PyTorch 2.16.0, NumPy 2.5.5. No time was measured here.

The network in the page is the older NumPy run in `../cnn-mnist/`, which also
holds the fully connected networks' first results and the timings of the
second layer. The figures' models and tests are in
`src/figures/ml/deep-learning/convolutional-neural-networks/`.
