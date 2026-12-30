"""Time Whisper's English models with the real weights at several encoder lengths. Needs the machine to itself.

  python timing.py WEIGHTS CLIP.wav RUNS OUT.json [models]

encoder: the blocks after the stem, on the first T rows, with torch's own attention kernel (`fused`, what
openai/whisper calls) and with the scores written out and softmaxed (`plain`).
sentence: everything from samples to text for one clip, whole window against 50+50.
"""
import json, sys, time, platform
import numpy as np, torch
from pruner import fixed_margin, prune
from whisper_torch import NO_TS, SOT, Whisper, log_mel, read_wav

LENGTHS = [100, 250, 500, 750, 1000, 1250, 1500]


def runs(f, n):
    f()
    out = []
    for _ in range(n):
        t = time.perf_counter(); f(); out.append(round((time.perf_counter() - t) * 1e3, 3))
    return out


def main(weights, clip, n, path, models="tiny.en,base.en,small.en"):
    torch.set_num_threads(2)
    n, audio, res = int(n), read_wav(clip), {"torch": torch.__version__, "python": platform.python_version(), "threads": 2, "runs": n, "seconds": 0, "models": {}}
    res["seconds"] = len(audio) / 16000
    for name in models.split(","):
        m = Whisper(weights, name)
        mel = log_mel(audio)
        stem = m.stem(mel)
        x, r = stem + m.pos, {"width": m.width, "layers": m.layers, "fused": {}, "plain": {}, "step": {}, "cross": {}, "sentence": {}, "parts": {}}
        r["mel"], r["stem"] = runs(lambda: log_mel(audio), n), runs(lambda: m.stem(mel), n)
        for T in LENGTHS:
            r["fused"][T] = runs(lambda: m.blocks(x[:, :T]), n)
            r["plain"][T] = runs(lambda: m.blocks(x[:, :T], look=lambda i, w: None), n)
        for T in (250, 1500):  # where one block's time goes when the scores are written out
            d, h = m.width, m.heads
            y = x[:, :T]
            bq, q, k, bv, v, bo, o, b1, w1, b2, w2 = m.enc[0]
            Q, K, V = m._split(y @ q), m._split(y @ k).transpose(2, 3).contiguous(), m._split(y @ v)
            s = Q @ K
            r["parts"][T] = {"projections": runs(lambda: (y @ q, y @ k, y @ v, y @ o), n), "mlp": runs(lambda: torch.nn.functional.gelu(y @ w1) @ w2, n),
                             "products": runs(lambda: (Q @ K, s @ V), n), "softmax": runs(lambda: torch.softmax(s, -1), n)}
            enc = m.blocks(y)
            r["cross"][T] = runs(lambda: m.cross_kv(enc), n)
            kv, ids = m.cross_kv(enc), torch.randint(0, 50000, (24,))

            def write():
                st = m.start(kv)
                m.step(st, torch.tensor([[SOT, NO_TS]]))
                for i in ids:
                    m.step(st, i[None, None])
            r["step"][T] = [round(t / 25, 4) for t in runs(write, n)]
        for k, cut in (("full", None), ("50+50", fixed_margin(len(audio)))):
            def sentence():
                y = m.blocks(prune(m.stem(log_mel(audio)), m.pos, cut))
                r["text " + k] = len(m.greedy([y])[0])
            r["sentence"][k] = runs(sentence, n)
        res["models"][name] = r
        print(name, {k: {t: float(np.median(v)) for t, v in r[k].items()} for k in ("fused", "plain", "step", "cross", "sentence")}, file=sys.stderr)
        json.dump(res, open(path, "w"), indent=1)


if __name__ == "__main__":
    main(*sys.argv[1:])
