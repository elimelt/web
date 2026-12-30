"""The code printed in the note against the lab's own model: python test_listings.py"""

import numpy as np
import torch

import cover as C
import xattn_lab as X
from block import DecoderLayer
from cross_attention import attend

p, cfg, vocab = C.load(C.os.path.join(C.HERE, C.WEIGHTS[1]))
d, H, dh = cfg["d"], cfg["heads"], cfg["d"] // cfg["heads"]
rng = np.random.default_rng(0)
writing, reading = rng.normal(size=(11, d)), rng.normal(size=(16, d))


def test_attend():
    """One head of layer 2's cross-attention, biases left out, against mha."""
    q = {k: v for k, v in p.items()}
    for k in "qkvo":
        q[f"d1.ca.b{k}"] = np.zeros(d)
    q["d1.ca.wo"] = np.eye(d)
    want, maps = X.mha(q, "d1.ca", writing[None], reading[None], H, 0.0)
    for h in range(H):
        s = slice(h * dh, (h + 1) * dh)
        got, w = attend(writing, reading, *(p[f"d1.ca.w{k}"][:, s] for k in "qkv"))
        assert w.shape == (11, 16)
        assert np.allclose(w.sum(-1), 1)
        assert np.allclose(w, maps[0, h], atol=1e-12)
        assert np.allclose(got, want[0][:, s], atol=1e-12)


def test_block():
    """The two PyTorch decoder layers with the trained weights give the lab's logits."""
    pairs = [("8. Dezember 2026", "2026-12-08", "", ""), ("14 de julio de 1969", "1969-07-14", "", "")]
    src, dec_in, _ = X.encode_batch(pairs, {c: i for i, c in enumerate(vocab)})
    src, dec_in = src[1:], dec_in[1:]  # the second pair has no padding
    logits, _ = X.forward(p, cfg, src, dec_in)
    x = p["emb"][src] * np.sqrt(d) + X.sinusoid(src.shape[1], d)
    for l in range(cfg["enc"]):
        x = X.layer_norm(x + X.mha(p, f"e{l}.sa", x, x, H, 0.0)[0], p[f"e{l}.ln1.g"], p[f"e{l}.ln1.b"])
        x = X.layer_norm(x + X.ffn(p, f"e{l}.ff", x), p[f"e{l}.ln2.g"], p[f"e{l}.ln2.b"])
    y = torch.tensor(p["emb"][dec_in] * np.sqrt(d) + X.sinusoid(dec_in.shape[1], d))
    for l in range(cfg["dec"]):
        layer = DecoderLayer(d, H, cfg["ff"]).double()
        state = {}
        for ours, theirs in (("self_attn", "sa"), ("cross_attn", "ca")):
            for k in "qkvo":
                state[f"{ours}.w{k}.weight"] = p[f"d{l}.{theirs}.w{k}"].T
                state[f"{ours}.w{k}.bias"] = p[f"d{l}.{theirs}.b{k}"]
        for i, k in ((0, 1), (2, 2)):
            state[f"ff.{i}.weight"], state[f"ff.{i}.bias"] = p[f"d{l}.ff.w{k}"].T, p[f"d{l}.ff.b{k}"]
        for i in (1, 2, 3):
            state[f"ln{i}.weight"], state[f"ln{i}.bias"] = p[f"d{l}.ln{i}.g"], p[f"d{l}.ln{i}.b"]
        layer.load_state_dict({k: torch.tensor(v.copy()) for k, v in state.items()})
        y = layer(y, torch.tensor(x))
    assert np.allclose((y.detach().numpy() @ p["emb"].T), logits, atol=1e-9)


def test_order():
    """Without positions, shuffling the source only shuffles the encoder's rows."""
    ids = np.array([[vocab.index(c) for c in "8. Dezember 2026"]])
    order = rng.permutation(ids.shape[1])

    def encode(ids, positions):
        x = p["emb"][ids] * np.sqrt(d) + positions * X.sinusoid(ids.shape[1], d)
        for l in range(cfg["enc"]):
            x = X.layer_norm(x + X.mha(p, f"e{l}.sa", x, x, H, 0.0)[0], p[f"e{l}.ln1.g"], p[f"e{l}.ln1.b"])
            x = X.layer_norm(x + X.ffn(p, f"e{l}.ff", x), p[f"e{l}.ln2.g"], p[f"e{l}.ln2.b"])
        return x

    assert np.allclose(encode(ids, 0)[:, order], encode(ids[:, order], 0), atol=1e-10)
    assert not np.allclose(encode(ids, 1)[:, order], encode(ids[:, order], 1), atol=0.1)


if __name__ == "__main__":
    for t in (test_attend, test_block, test_order):
        t()
        print("ok", t.__name__)
