"""The two ends join to the same K,V, and to the same next output, as computing everything.  python -m pytest -q"""
import numpy as np
import pytest
import torch
from meet import Prompt, fill
from model import Model


@pytest.fixture(scope="module")
def prompt(tmp_path_factory):
    p = Prompt(Model(d=128, layers=3, heads=4, kv_heads=2, ff=256), 512, 16, 4, str(tmp_path_factory.mktemp("kv") / "kv"))
    p.store()
    return p, p.kv.clone()


def last(p, kv):
    """The model's output for one more token after the whole prompt."""
    y = torch.ones(1, p.m.d)
    for i in range(p.m.layers):
        past = tuple(kv[:, i, s].permute(1, 0, 2, 3).reshape(p.m.kv_heads, -1, p.m.hd) for s in (0, 1))
        y, _, _ = p.m.layer(i, y, past)
    return y


def test_chunks_equal_one_pass(prompt):
    p, want = prompt
    y = p.x
    for i in range(p.m.layers):
        y, k, v = p.m.layer(i, y)
        for s, got in ((0, k), (1, v)):
            np.testing.assert_allclose(got, want[:, i, s].permute(1, 0, 2, 3).reshape(got.shape), atol=1e-4)


@pytest.mark.parametrize("ratio", [0.25, 1, 4])
def test_both_ends_meet(prompt, ratio):
    p, want = prompt
    alone, _ = fill(p)
    _, log = fill(p, rate=ratio * p.pieces * p.bytes / alone)
    computed = [j + i for _, j, count, who in log if who == "computed" for i in range(count)]
    loaded = [j for _, j, _, who in log if who == "loaded"]
    assert computed == list(range(len(computed)))  # from the front
    assert loaded == list(range(p.pieces - 1, len(computed) - 1, -1))  # from the back, every piece once
    torch.testing.assert_close(p.kv, want)
    torch.testing.assert_close(last(p, p.kv), last(p, want))


def test_a_chunk_shrinks_as_pieces_arrive(prompt):
    p, want = prompt
    fill(p)
    ends = iter([20, 20, 19, 18])  # at the start, then before each layer
    out = p.compute(16, lambda: next(ends))
    assert len(out) == 2
    torch.testing.assert_close(out, want[16:18])


def test_only_loading(prompt):
    p, want = prompt
    _, log = fill(p, rate=1e9, compute=False)
    assert len(log) == p.pieces and torch.equal(p.kv, want)
