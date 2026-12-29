import torch

# weight gradients nobody waits for
later = []


class SplitLinear(torch.autograd.Function):
    @staticmethod
    def forward(ctx, x, w):
        ctx.save_for_backward(x, w)
        return x @ w

    @staticmethod
    def backward(ctx, g):
        x, w = ctx.saved_tensors
        later.append((w, x, g))
        # what the stage before is waiting for
        return g @ w.T, None


def weight_gradients():
    while later:
        w, x, g = later.pop()
        dw = x.T @ g
        w.grad = dw if w.grad is None else w.grad + dw
