"""split_linear.py against autograd's own backward pass.

  python3 content/ml/training-systems/distributed/pipeline-schedules/test_split_linear.py
"""

import torch

from split_linear import SplitLinear, weight_gradients

torch.manual_seed(0)
sizes = [6, 16, 16, 3]
ws = [torch.randn(a, b, dtype=torch.float64) for a, b in zip(sizes, sizes[1:])]


def run(matmul, microbatches):
    params = [w.clone().requires_grad_() for w in ws]
    grads_in = []
    for x in microbatches:
        x = x.clone().requires_grad_()
        y = x
        for w in params:
            y = torch.tanh(matmul(y, w))
        y.square().sum().backward()
        grads_in.append(x.grad)
    return params, grads_in


# Tokens by width, and sequences by tokens by width.
for shape in [(5, 6), (4, 5, 6)]:
    data = [torch.randn(*shape, dtype=torch.float64) for _ in range(4)]
    ref, ref_in = run(torch.matmul, data)
    got, got_in = run(SplitLinear.apply, data)

    # The backward pass is over for all four microbatches: every input
    # gradient is there, and no weight gradient is.
    assert all(torch.equal(a, b) for a, b in zip(ref_in, got_in))
    assert all(w.grad is None for w in got)
    weight_gradients()
    worst = max((a.grad - b.grad).abs().max().item() for a, b in zip(ref, got))
    assert worst < 1e-13, worst
    print(shape, "input gradients equal, weight gradients within", worst)
