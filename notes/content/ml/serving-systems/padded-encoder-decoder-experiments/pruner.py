"""The cut: padding positions leave between the stem and the first block."""
import math
import torch

N_CTX = 1500  # positions in the 30 s window, 20 ms each


def fixed_margin(samples, k=50, min_cut=100):
    """Keep k positions after the sound and the last k of the window."""
    n_c = math.ceil(samples / 320)  # 16 kHz, 320 samples a position
    start, end = n_c + k, N_CTX - k
    return (start, end) if end - start >= min_cut else None


def percent_kept(samples, p=0.2, min_cut=100):
    """Keep a share p of the padding, half on each side of the cut."""
    n_c = math.ceil(samples / 320)
    side = round(p * (N_CTX - n_c) / 2)
    start, end = n_c + side, N_CTX - side
    return (start, end) if end - start >= min_cut else None


def prune(x, positions, cut):
    """x: (batch, 1500, width) from the stem, before positions are added."""
    if cut is None:
        return x + positions
    start, end = cut
    x = torch.cat((x[:, :start], x[:, end:]), dim=1)
    kept = torch.cat((positions[:start], positions[end:]))
    return x + kept
