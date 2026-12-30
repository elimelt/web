"""The decoder's attention over the window for one recording, averaged over the heads and over the words written.

  python attention_profile.py WEIGHTS TIMIT MODEL RECORDING OUT.json

`writing` and `end` have one share for every 10 positions. `end` is the step that should give the end token.
"""
import json, math, sys
import torch
from cuts import clips
from pruner import N_CTX
from whisper_torch import NO_TS, SOT, Whisper, log_mel

weights, timit, model, name, path = sys.argv[1:]
m, (_, audio, _) = Whisper(weights, model), next(c for c in clips(timit) if c[0] == name)
y = m.blocks(m.stem(log_mel(audio)) + m.pos)
ids, seen = m.greedy([y])[0], []
m.step(m.start(m.cross_kv(y)), torch.tensor([[SOT, NO_TS, *ids]]), look=lambda l, w: seen.append(w[0]))
w = torch.stack(seen).mean((0, 1))  # (queries, positions)
bins = lambda v: [round(float(x), 5) for x in v.reshape(N_CTX // 10, 10).sum(1)]
json.dump({"recording": name, "sound": math.ceil(len(audio) / 320), "writing": bins(w[1:-1].mean(0)), "end": bins(w[-1])}, open(path, "w"))
