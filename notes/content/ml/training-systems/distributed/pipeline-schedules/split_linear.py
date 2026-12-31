import torch

# weight gradients to compute later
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
        # input gradient, for the previous stage
        return g @ w.T, None


def weight_gradients():
    while later:
        w, x, g = later.pop()
        dw = x.flatten(0, -2).T @ g.flatten(0, -2)
        w.grad = dw if w.grad is None else w.grad + dw
