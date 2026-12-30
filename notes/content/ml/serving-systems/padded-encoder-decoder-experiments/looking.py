"""Where does attention go near the end of the window?

  python looking.py WEIGHTS TIMIT MODEL OUT.json [part/parts]

For the whole window and for 50+50: the share of each head's attention that falls on the sound, on the 50
positions after it, on the last 50 of the window, and on the padding between. The decoder is read twice: while
it writes the transcript, and at the one step whose output should be the end token.
"""
import json, math, sys
import torch
from cuts import clips, margins
from pruner import N_CTX, prune
from whisper_torch import NO_TS, SOT, Whisper, log_mel


def shares(w, n_c, T):
    """w: (heads, queries, T) -> mean over queries of [sound, next 50, between, last 50, the last one]"""
    e = [w[..., :n_c], w[..., n_c: n_c + 50], w[..., n_c + 50: T - 50], w[..., T - 50:], w[..., T - 1:]]
    return torch.stack([x.sum(-1).mean(-1) for x in e], -1)


def main(weights, timit, model, path, part="0/1"):
    torch.set_num_threads(1)
    m, (i, n), total, count = Whisper(weights, model), map(int, part.split("/")), {}, 0
    for name, audio, ref in clips(timit)[i::n]:
        stem, n_c = m.stem(log_mel(audio)), math.ceil(len(audio) / 320)
        full = None
        for k, cut in (("full", None), ("50+50", margins(len(audio), 50, 50))):
            enc, x = [], prune(stem, m.pos, cut)
            T = x.shape[1]
            y = m.blocks(x, look=lambda l, w: enc.append(shares(w[0, :, :n_c], n_c, T)))
            if full is None:
                full = m.greedy([y])[0]
            wr, end = [], []
            def look(l, w):
                wr.append(shares(w[0, :, 1:-1], n_c, T))
                end.append(shares(w[0, :, -1:], n_c, T))
            m.step(m.start(m.cross_kv(y)), torch.tensor([[SOT, NO_TS, *full]]), look=look)
            for part_, v in (("encoder", enc), ("writing", wr), ("end", end)):
                key = f"{k} {part_}"
                total[key] = total.get(key, 0) + torch.stack(v)
        count += 1
    json.dump({"clips": count, "columns": ["sound", "next 50", "between", "last 50", "last one"],
               "shares": {k: (v / count).tolist() for k, v in total.items()}}, open(path, "w"))


if __name__ == "__main__":
    main(*sys.argv[1:])
