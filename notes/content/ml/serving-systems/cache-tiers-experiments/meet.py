"""Fill one prompt's K,V from both ends: compute from the front, load from the back.

The loader delivers pieces of `piece` tokens, last piece first, read from a
file of real stored K,V and held to `rate` bytes a second. The model computes
`chunk` pieces at a time, because small chunks slow it down. Between two layers
it lets go of the pieces that were loaded in the meantime: a token never needs
the ones after it.
"""
import os
import threading
import time
import numpy as np
import torch


class Prompt:
    """The prompt's embeddings, room for its K,V, and a file that holds them from an earlier run."""

    def __init__(self, model, tokens, piece, chunk, path):
        self.m, self.n, self.piece, self.chunk, self.path = model, tokens, piece, chunk, path
        self.pieces = tokens // piece
        self.x = torch.randn(tokens, model.d, generator=torch.Generator().manual_seed(1))
        self.bytes = piece * model.kv_bytes
        self.kv = torch.zeros(self.pieces, model.layers, 2, model.kv_heads, piece, model.hd)

    def compute(self, j, end):
        """K,V of the pieces from j on, at most a chunk of them; needs pieces 0..j-1.
        end() is the first piece that has been loaded. Returns pieces by layers by K,V."""
        c = min(self.chunk, end() - j)
        y, out = self.x[j * self.piece : (j + c) * self.piece], self.kv.new_empty(max(c, 0), *self.kv.shape[1:])
        for i in range(self.m.layers):
            c = min(c, end() - j)
            if c <= 0:
                return out[:0]
            past = None
            if j:
                past = tuple(self.kv[:j, i, s].permute(1, 0, 2, 3).reshape(self.m.kv_heads, -1, self.m.hd) for s in (0, 1))
            y, k, v = self.m.layer(i, y[: c * self.piece], past)
            for s, new in ((0, k), (1, v)):
                out[:c, i, s] = new.view(self.m.kv_heads, c, self.piece, self.m.hd).transpose(0, 1)
        return out[:c]

    def store(self):
        fill(self)
        self.kv.numpy().tofile(self.path)


def fill(p, rate=None, compute=True):
    """Fill p.kv from nothing. Returns seconds and a log of (seconds, first piece, pieces, 'computed' or 'loaded')."""
    p.kv.zero_()
    front, back, log = 0, p.pieces, []  # pieces before `front` are computed, from `back` on loaded
    lock, finished = threading.Lock(), threading.Event()
    t0 = time.perf_counter()

    def note(j, count, who):
        log.append((time.perf_counter() - t0, j, count, who))
        if front >= back:
            finished.set()

    def loader():
        nonlocal back
        due, f = t0, os.open(p.path, os.O_RDONLY)
        for j in reversed(range(p.pieces)):
            raw = os.pread(f, p.bytes, j * p.bytes)
            due += p.bytes / rate
            if finished.wait(max(0, due - time.perf_counter())):
                break
            with lock:
                if j < front:
                    break
                p.kv[j] = torch.from_numpy(np.frombuffer(raw, np.float32).copy()).view(p.kv[0].shape)
                back = j
                note(j, 1, "loaded")
        os.close(f)

    if rate:
        th = threading.Thread(target=loader)
        th.start()
    while compute and front < back:
        new = p.compute(front, lambda: back)
        with lock:
            c = min(len(new), back - front)
            if c > 0:
                p.kv[front : front + c] = new[:c]
                front += c
                note(front - c, c, "computed")
    finished.wait()
    if rate:
        th.join()
    return log[-1][0], log
