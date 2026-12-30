"""Encode the whole window, then hide parts of the result from the decoder.

  python hidden.py WEIGHTS TIMIT MODEL OUT.json [part/parts]

If a transcript still runs on when only the decoder misses the window's end, it is the decoder that needs it.
"""
import json, math, os, sys
import torch
from cuts import clips
from pruner import N_CTX
from whisper_torch import Whisper, log_mel, word_errors, words


def main(weights, timit, model, path, part="0/1"):
    torch.set_num_threads(int(os.environ.get("OMP_NUM_THREADS", 1)))
    m, (i, n), out, count, said = Whisper(weights, model), map(int, part.split("/")), {}, 0, 0
    for name, audio, ref in clips(timit)[i::n]:
        y, n_c = m.blocks(m.stem(log_mel(audio)) + m.pos), math.ceil(len(audio) / 320)
        see = {"everything": y, "without the last 50": y[:, :-50], "without the last 100": y[:, :-100], "sound only": y[:, :n_c],
               "sound and the last 50": torch.cat((y[:, :n_c], y[:, -50:]), 1), "sound and the next 50": y[:, : n_c + 50],
               "without the padding between": torch.cat((y[:, : n_c + 50], y[:, -50:]), 1)}
        full = m.greedy([see["everything"]])[0]
        for k, e in see.items():
            ids = full if k == "everything" else m.greedy([e])[0]
            h = words(m.text(ids))
            r = out.setdefault(k, {"errors": 0, "ran_on": 0, "end": []})
            r["errors"] += word_errors(ref, h)
            r["ran_on"] += len(h) > 2 * len(ref)
            r["end"].append(m.end_probability(e, full))
        count, said = count + 1, said + len(ref)
        json.dump({"clips": count, "words": said, "decoder sees": {k: {"wer": round(100 * v["errors"] / said, 1), "ran_on": v["ran_on"],
                   "end_median": round(float(torch.tensor(v["end"]).median()), 3)} for k, v in out.items()}}, open(path, "w"), indent=1)


if __name__ == "__main__":
    main(*sys.argv[1:])
