"""Shared pieces of the DDP experiments: the model, the clock, byte counters.

The model is a stack of pre-LayerNorm MLP residual blocks (width 512, hidden
2048), 12 blocks and an output head, 25.5 M parameters in 76 tensors. It has
the parameter layout of a transformer's MLP sublayers (two 4 MiB matrices and
four small vectors per block) without attention, so every block's backward
takes the same time and the gradient-ready order is easy to read.
"""

import os
import time

import torch
import torch.nn as nn

D_MODEL = 512
D_FF = 2048
N_BLOCKS = 12


class Block(nn.Module):
    def __init__(self, d=D_MODEL, ff=D_FF):
        super().__init__()
        self.ln = nn.LayerNorm(d)
        self.fc1 = nn.Linear(d, ff)
        self.fc2 = nn.Linear(ff, d)

    def forward(self, x):
        return x + self.fc2(torch.nn.functional.gelu(self.fc1(self.ln(x))))


class Stack(nn.Module):
    def __init__(self, n_blocks=N_BLOCKS, d=D_MODEL, ff=D_FF):
        super().__init__()
        self.blocks = nn.ModuleList(Block(d, ff) for _ in range(n_blocks))
        self.ln_f = nn.LayerNorm(d)
        self.head = nn.Linear(d, d)

    def forward(self, x):
        for b in self.blocks:
            x = b(x)
        return self.head(self.ln_f(x))


def now():
    """System-wide CLOCK_MONOTONIC in seconds, comparable across processes."""
    return time.perf_counter()


def wchar():
    """Bytes this process has written (gloo's TCP sends are its only writes during a step)."""
    with open("/proc/self/io") as f:
        for line in f:
            if line.startswith("wchar:"):
                return int(line.split()[1])
    raise RuntimeError("no wchar in /proc/self/io")


def param_names(model):
    return [n for n, _ in model.named_parameters()]


def env_info():
    import platform
    import sys

    cpu = "unknown"
    try:
        with open("/proc/cpuinfo") as f:
            for line in f:
                if line.startswith("model name"):
                    cpu = line.split(":", 1)[1].strip()
                    break
    except OSError:
        pass
    return {
        "python": sys.version.split()[0],
        "torch": torch.__version__,
        "cpu": cpu,
        "nproc": os.cpu_count(),
        "platform": platform.platform(),
        "omp_threads": os.environ.get("OMP_NUM_THREADS"),
    }
