"""Where one recording's time goes, from samples to text. Needs the machine to itself.

  python breakdown.py WEIGHTS CLIP.wav RUNS OUT.json [models]

The same work as `sentence` in timing.py, with a clock read between its stages. Each stage's time is its median, ms.
"""
import json, sys, time
import numpy as np, torch
from pruner import fixed_margin, prune
from whisper_torch import EOT, NO_TS, SOT, SPACE, TS0, Whisper, log_mel, read_wav

STAGES = ["spectrogram and stem", "encoder blocks", "keys and values for the decoder", "decoder passes"]


def once(m, audio, cut):
    never = torch.tensor(m.never + list(range(TS0, m.tok.shape[0])))
    t = [time.perf_counter()]
    x = prune(m.stem(log_mel(audio)), m.pos, cut); t.append(time.perf_counter())
    y = m.blocks(x); t.append(time.perf_counter())
    st = m.start(m.cross_kv(y)); t.append(time.perf_counter())
    ids, new = [], [SOT, NO_TS]
    while len(ids) < 224:
        l = m.step(st, torch.tensor([new]))[0, -1]
        l[never] = -torch.inf
        if not ids:
            l[[SPACE, EOT]] = -torch.inf
        i = int(l.argmax())
        if i == EOT:
            break
        ids.append(i)
        new = [i]
    t.append(time.perf_counter())
    return [1e3 * (b - a) for a, b in zip(t, t[1:])], ids


def main(weights, clip, n, path, models="tiny.en,base.en,small.en"):
    torch.set_num_threads(2)
    audio, out = read_wav(clip), {"torch": torch.__version__, "threads": 2, "runs": int(n), "models": {}}
    for name in models.split(","):
        m, out["models"][name] = Whisper(weights, name), {}
        for k, cut in (("full", None), ("50+50", fixed_margin(len(audio)))):
            once(m, audio, cut)
            runs = [once(m, audio, cut) for _ in range(int(n))]
            ms = np.median([r[0] for r in runs], 0)
            out["models"][name][k] = {"passes": len(runs[0][1]) + 1, "total": round(float(np.median([sum(r[0]) for r in runs])), 1),
                                      **{s: round(float(v), 1) for s, v in zip(STAGES, ms)}}
            print(name, k, out["models"][name][k], file=sys.stderr)
    json.dump(out, open(path, "w"), indent=1)


if __name__ == "__main__":
    main(*sys.argv[1:])
