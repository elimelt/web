"""Whisper's English models in torch, small enough to open up.

Weights are read from the ONNX files that k2-fsa exports from openai/whisper:
  github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/
    sherpa-onnx-whisper-{tiny,base,small}.en.tar.bz2
`python whisper_torch.py WEIGHTS tiny.en CLIP.wav` compares this code with the
export run by onnxruntime, for the encoder's output and for the decoder's logits.
"""
import base64, os, re, sys, wave
import numpy as np, torch, torch.nn.functional as F

torch.set_grad_enabled(False)
SOT, EOT, NO_TS, TS0, SPACE = 50257, 50256, 50362, 50363, 220


def read_wav(path):
    with wave.open(path) as w:
        assert w.getframerate() == 16000 and w.getnchannels() == 1
        return np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768


def mel_filters():
    k = np.log(6.4) / 27
    to = lambda h: np.where(h >= 1000, 15 + np.log(np.maximum(h, 1e-9) / 1000) / k, h * 3 / 200)
    inv = lambda m: np.where(m >= 15, 1000 * np.exp(k * (m - 15)), m * 200 / 3)
    p = inv(np.linspace(to(np.array(0.0)), to(np.array(8000.0)), 82))
    f, d = np.linspace(0, 8000, 201), np.diff(p)
    up, down = (f - p[:-2, None]) / d[:-1, None], (p[2:, None] - f) / d[1:, None]
    return torch.tensor(np.maximum(0, np.minimum(up, down)) * (2 / (p[2:] - p[:-2]))[:, None], dtype=torch.float32)


FILTERS = mel_filters()


def log_mel(audio, samples=480000):
    """80 x 3000 for the 30 s window. The clip is followed by zeros."""
    x = torch.zeros(samples)
    x[: len(audio)] = torch.tensor(audio)
    s = torch.stft(x, 400, 160, window=torch.hann_window(400), return_complex=True)[:, :-1].abs() ** 2
    m = torch.clamp(FILTERS @ s, min=1e-10).log10()
    return (torch.maximum(m, m.max() - 8) + 4) / 4


def initializers(path):
    import onnx
    from onnx import numpy_helper as nh
    g = onnx.load(path)
    named, rest = {}, []
    for i in g.graph.initializer:
        t = torch.tensor(nh.to_array(i).copy()).float()
        if i.name.startswith("onnx::"):
            rest.append(t)
        else:
            named[re.sub(r"^(audioEncoder|textDecoder)\.", "", i.name)] = t
    return named, rest, {p.key: p.value for p in g.metadata_props}


class Whisper:
    def __init__(self, folder, name):
        d = os.path.join(folder, f"sherpa-onnx-whisper-{name}", f"{name}-")
        self.files = (d + "encoder.onnx", d + "decoder.onnx")
        self.e, r, meta = initializers(self.files[0])
        self.d, q, _ = initializers(self.files[1])
        self.layers, self.heads = int(meta["n_audio_layer"]), int(meta["n_audio_head"])
        self.width = int(meta["n_audio_state"])
        L = self.layers
        self.conv = r[:4]
        self.enc = [r[4 + 11 * i: 15 + 11 * i] for i in range(L)]
        self.cross = [r[4 + 11 * L + 3 * i: 7 + 11 * L + 3 * i] for i in range(L)]
        self.dec = [q[15 * i: 15 + 15 * i] for i in range(L)]
        assert len(r) == 4 + 14 * L and len(q) == 15 * L, (len(r), len(q))
        self.pos = self.e["positional_embedding"]
        self.tok, self.tpos = self.d["token_embedding.weight"], self.d["positional_embedding"]
        self.pieces = [base64.b64decode(l.split()[0]) if l.split() else b"" for l in open(d + "tokens.txt")]
        # What openai/whisper suppresses, and every special token but the ends and the timestamps.
        self.never = [int(x) for x in meta["non_speech_tokens"].split(",")] + [SOT, *range(50357, 50363)]

    def _ln(self, x, w, p):
        return F.layer_norm(x, (self.width,), w[p + ".weight"], w[p + ".bias"])

    def _split(self, x):  # (batch, length, width) -> (batch, heads, length, width/heads)
        return x.unflatten(-1, (self.heads, -1)).transpose(1, 2)

    def _join(self, x):
        return x.transpose(1, 2).flatten(2)

    def stem(self, mel):
        """(80, frames) -> (1, frames / 2, width), before positions are added."""
        x = F.gelu(F.conv1d(mel[None], self.conv[0], self.conv[1], padding=1))
        return F.gelu(F.conv1d(x, self.conv[2], self.conv[3], stride=2, padding=1)).transpose(1, 2)

    def blocks(self, x, look=None):
        """The encoder after the stem. `look(layer, attention)` sees each layer's weights."""
        for i, (bq, q, k, bv, v, bo, o, b1, w1, b2, w2) in enumerate(self.enc):
            h, s = self._ln(x, self.e, f"blocks.{i}.attn_ln"), self._split
            if look is None:
                a = F.scaled_dot_product_attention(s(h @ q + bq), s(h @ k), s(h @ v + bv))
            else:
                w = torch.softmax(s(h @ q + bq) @ s(h @ k).transpose(2, 3) * (self.width // self.heads) ** -0.5, -1)
                look(i, w)
                a = w @ s(h @ v + bv)
            x = x + self._join(a) @ o + bo
            x = x + F.gelu(self._ln(x, self.e, f"blocks.{i}.mlp_ln") @ w1 + b1) @ w2 + b2
        return self._ln(x, self.e, "ln_post")

    def cross_kv(self, y):
        return [(self._split(y @ k), self._split(y @ v + bv)) for k, bv, v in self.cross]

    def start(self, kv, mask=None):
        """Decoder state over cross keys and values. `mask`: (batch, positions), True where real."""
        return {"kv": kv, "mask": None if mask is None else mask[:, None, None, :], "self": [None] * self.layers, "n": 0}

    def step(self, st, tokens, look=None):
        """tokens (batch, n) -> logits (batch, n, vocabulary); the state grows by n."""
        n, s, scale = tokens.shape[1], self._split, (self.width // self.heads) ** -0.5
        x = self.tok[tokens] + self.tpos[st["n"]: st["n"] + n]
        causal = None
        if n > 1:
            causal = torch.ones(n, st["n"] + n, dtype=torch.bool).tril(st["n"])
        for i, (bq, q, k, bv, v, bo, o, cbq, cq, cbo, co, b1, w1, b2, w2) in enumerate(self.dec):
            h = self._ln(x, self.d, f"blocks.{i}.attn_ln")
            K, V = s(h @ k), s(h @ v + bv)
            if st["self"][i] is not None:
                K, V = torch.cat((st["self"][i][0], K), 2), torch.cat((st["self"][i][1], V), 2)
            st["self"][i] = (K, V)
            x = x + self._join(F.scaled_dot_product_attention(s(h @ q + bq), K, V, attn_mask=causal)) @ o + bo
            h = self._ln(x, self.d, f"blocks.{i}.cross_attn_ln")
            Q, (CK, CV) = s(h @ cq + cbq), st["kv"][i]
            if look is None:
                a = F.scaled_dot_product_attention(Q, CK, CV, attn_mask=st["mask"])
            else:
                w = torch.softmax(Q @ CK.transpose(2, 3) * scale, -1)
                look(i, w)
                a = w @ CV
            x = x + self._join(a) @ co + cbo
            x = x + F.gelu(self._ln(x, self.d, f"blocks.{i}.mlp_ln") @ w1 + b1) @ w2 + b2
        st["n"] += n
        return self._ln(x, self.d, "ln") @ self.tok.T

    def text(self, ids):
        return b"".join(self.pieces[i] for i in ids if i < EOT).decode("utf8", "replace")

    def greedy(self, encoded, limit=224):
        """Greedy transcripts, no timestamps, for encoder outputs of any lengths, as one batch.

        A list of token lists. One that never wrote the end token has `limit` tokens.
        224 is openai/whisper's own limit.
        """
        B, T = len(encoded), max(y.shape[1] for y in encoded)
        y = torch.cat([F.pad(e, (0, 0, 0, T - e.shape[1])) for e in encoded])
        mask = torch.stack([torch.arange(T) < e.shape[1] for e in encoded]) if B > 1 else None
        st, out = self.start(self.cross_kv(y), mask), [[] for _ in range(B)]
        never = torch.tensor(self.never + list(range(TS0, self.tok.shape[0])))
        live, t = list(range(B)), torch.tensor([[SOT, NO_TS]] * B)
        while live:
            l = self.step(st, t)[:, -1]
            l[:, never] = -torch.inf
            if not out[live[0]]:
                l[:, [SPACE, EOT]] = -torch.inf
            nxt, keep = l.argmax(-1).tolist(), []
            for j, b in enumerate(live):
                if nxt[j] == EOT:
                    continue
                out[b].append(nxt[j])
                if len(out[b]) < limit:
                    keep.append(j)
            if len(keep) < len(live):  # drop finished rows
                ix = torch.tensor(keep, dtype=torch.long)
                st["kv"] = [(a[ix], b[ix]) for a, b in st["kv"]]
                st["self"] = [(a[ix], b[ix]) for a, b in st["self"]]
                if mask is not None:
                    st["mask"] = st["mask"][ix]
                nxt, live = [nxt[j] for j in keep], [live[j] for j in keep]
            t = torch.tensor(nxt)[:, None]
        return out

    def end_probability(self, encoded, ids):
        """P(end token) after `ids`, with nothing suppressed."""
        l = self.step(self.start(self.cross_kv(encoded)), torch.tensor([[SOT, NO_TS, *ids]]))[0, -1]
        return float(torch.softmax(l, -1)[EOT])


def words(s):
    return re.sub(r"[^a-z' ]", " ", s.lower().replace("-", " ")).split()


def word_errors(ref, hyp):
    d = list(range(len(hyp) + 1))
    for i, x in enumerate(ref, 1):
        p, d = d, [i] + [0] * len(hyp)
        for j, y in enumerate(hyp, 1):
            d[j] = min(p[j] + 1, d[j - 1] + 1, p[j - 1] + (x != y))
    return d[-1]


if __name__ == "__main__":
    import onnxruntime as ort
    m = Whisper(sys.argv[1], sys.argv[2])
    mel = log_mel(read_wav(sys.argv[3]))
    y = m.blocks(m.stem(mel) + m.pos)
    kv = m.cross_kv(y)
    k, v = ort.InferenceSession(m.files[0]).run(None, {"mel": mel[None].numpy()})
    for i in range(m.layers):
        for mine, theirs in ((kv[i][0], k[i]), (kv[i][1], v[i])):
            err = np.abs(m._join(mine).numpy() - theirs).max()
            assert err < 1e-3 * np.abs(theirs).max(), (i, err)
    ids = m.greedy([y])[0]
    t = [SOT, NO_TS, *ids]
    zero = np.zeros((m.layers, 1, 448, m.width), np.float32)
    l = ort.InferenceSession(m.files[1]).run(["logits"], {
        "tokens": np.array([t], np.int64), "in_n_layer_self_k_cache": zero, "in_n_layer_self_v_cache": zero,
        "n_layer_cross_k": k, "n_layer_cross_v": v, "offset": np.zeros(1, np.int64)})[0]
    mine = m.step(m.start(kv), torch.tensor([t]))
    print(m.text(ids), "| largest logit difference", np.abs(mine.numpy() - l).max(), "of", np.abs(l).max())
    assert np.abs(mine.numpy() - l).max() < 1e-2
