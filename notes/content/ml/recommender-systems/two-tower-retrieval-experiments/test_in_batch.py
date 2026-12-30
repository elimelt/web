"""in_batch_loss gives the gradients that twotower.py works out by hand.

  python test_in_batch.py
"""
import sys
from pathlib import Path

import numpy as np
import torch

sys.path.insert(0, str(Path(__file__).parent))
import twotower as tt
from in_batch import in_batch_loss

NU, NI, DIM, BATCH = 40, 25, 8, 64


class Recorder(tt.LazyAdam):
    """Notes the first gradient of each table, summed over repeated rows."""
    seen = []

    def step(self, W, rows, g):
        Recorder.seen.append((W.copy(), rows.copy(), g.copy()))


def check(logq):
    rng = np.random.default_rng(3)
    data = dict(n_users=NU, n_items=NI, train_u=rng.integers(0, NU, BATCH),
                train_i=np.minimum(rng.geometric(0.15, BATCH) - 1, NI - 1))
    Recorder.seen = []
    plain, tt.LazyAdam = tt.LazyAdam, Recorder
    tt.train(data, "inbatch", BATCH, logq, 0, DIM, 1, 0.005, 0.0)
    tt.LazyAdam = plain
    (U, ru, gu), (V, rv, gv) = Recorder.seen
    counts = np.bincount(data["train_i"], minlength=NI)
    log_p = torch.tensor(np.log(np.maximum(counts, 1) / counts.sum()), dtype=torch.float32)
    U, V = torch.tensor(U, requires_grad=True), torch.tensor(V, requires_grad=True)
    ids = torch.tensor(data["train_i"])
    in_batch_loss(U[torch.tensor(data["train_u"])], V[ids], ids, log_p if logq else 0 * log_p).backward()
    assert len(ids.unique()) < BATCH  # the batch does hold repeats
    np.testing.assert_allclose(U.grad.numpy()[ru], gu, atol=1e-7)
    np.testing.assert_allclose(V.grad.numpy()[rv], gv, atol=1e-7)


if __name__ == "__main__":
    check(False)
    check(True)
    print("same gradients as twotower.py, with and without the correction")
