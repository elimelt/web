"""Fill one prompt's K,V from both ends: compute pieces from the front, load pieces from the back.

Every piece of `piece` tokens may be delivered by either side, and whichever
is first counts. The loader reads real stored K,V from a file and is held to
`rate` bytes a second. With redo=False a piece belongs to the side that starts
it, as in a simple work queue, and the other side won't touch it.
"""
import os
import threading
import time
import numpy as np
import torch


class Prompt:
    """The prompt's embeddings, room for its K,V, and a file that holds them from an earlier run."""

    def __init__(self, model, tokens, piece, path):
        self.m, self.n, self.piece, self.path = model, tokens, piece, path
        self.pieces = tokens // piece
        self.x = torch.randn(tokens, model.d, generator=torch.Generator().manual_seed(1))
        self.bytes = piece * model.kv_bytes
        self.kv = torch.zeros(self.pieces, model.layers, 2, model.kv_heads, piece, model.hd)

    def compute_piece(self, j, stop=lambda: False):
        """K,V of piece j from its tokens; needs pieces 0..j-1. Gives up, returning None, once stop() is true."""
        y, out = self.x[j * self.piece : (j + 1) * self.piece], torch.empty_like(self.kv[0])
        for i in range(self.m.layers):
            if stop():
                return None
            past = None
            if j:
                k, v = (self.kv[:j, i, s].permute(1, 0, 2, 3).reshape(self.m.kv_heads, -1, self.m.hd) for s in (0, 1))
                past = (k, v)
            y, out[i, 0], out[i, 1] = self.m.layer(i, y, past)
        return out

    def store(self):
        for j in range(self.pieces):
            self.kv[j] = self.compute_piece(j)
        self.kv.numpy().tofile(self.path)


def fill(p, rate=None, compute=True, redo=True):
    """Fill p.kv from nothing. Returns seconds and a log of (seconds, piece, 'computed' or 'loaded')."""
    p.kv.zero_()
    done, claimed, log = [False] * p.pieces, [False] * p.pieces, []
    lock, finished = threading.Lock(), threading.Event()
    t0 = time.perf_counter()

    def claim(j):
        with lock:
            if done[j] or (claimed[j] and not redo):
                return False
            claimed[j] = True
            return True

    def deliver(j, kv, who):
        with lock:
            if done[j]:
                return
            p.kv[j] = kv
            done[j] = True
            log.append((time.perf_counter() - t0, j, who))
            if all(done):
                finished.set()

    def loader():
        due, f = t0, os.open(p.path, os.O_RDONLY)
        for j in reversed(range(p.pieces)):
            if not claim(j):
                break
            raw = os.pread(f, p.bytes, j * p.bytes)
            due += p.bytes / rate
            if finished.wait(max(0, due - time.perf_counter())):
                break
            deliver(j, torch.from_numpy(np.frombuffer(raw, np.float32).copy()).view(p.kv[0].shape), "loaded")
        os.close(f)

    if rate:
        th = threading.Thread(target=loader)
        th.start()
    if compute:
        for j in range(p.pieces):
            if not claim(j):
                break
            kv = p.compute_piece(j, lambda: done[j])
            if kv is not None:
                deliver(j, kv, "computed")
    finished.wait()
    if rate:
        th.join()
    return log[-1][0], log
