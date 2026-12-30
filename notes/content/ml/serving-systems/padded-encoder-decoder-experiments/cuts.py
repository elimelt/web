"""Transcribe the 160 sentences of NLTK's TIMIT sample with padding cut in different ways.

  python cuts.py WEIGHTS TIMIT MODEL PLAN OUT.jsonl [part/parts] [join]

PLAN is `grid` (7 x 7 margins, controls, percentages), `short` (the main cuts only), `strategies` (both of
the note's strategies over their settings) or `zeros`: the main cuts, with the spectrogram itself filled up
with zeros, as openai/whisper's transcribe() does, where the others fill up the recording with silence. `join` puts that many sentences of one speaker
after each other, for longer clips. One JSON line per clip: for each cut the positions kept, word
errors, tokens written, whether the end token came, and P(end) after the whole window's transcript.
The lines hold the transcripts too. TIMIT's sample is CC BY-NC-SA, so summaries leave them out.
"""
import glob, json, math, os, sys
import torch
from pruner import N_CTX, fixed_margin, percent_kept, prune
from whisper_torch import Whisper, log_mel, read_wav, word_errors, words
import numpy as np

GRID = [0, 10, 25, 50, 100, 200, 400]


def clips(folder, join=1):
    """(name, audio, words) of every clip, in a fixed order that mixes speakers."""
    out = []
    for speaker in sorted(glob.glob(folder + "/dr*")):
        fs = sorted(glob.glob(speaker + "/*.wav"))
        for i in range(0, len(fs) - join + 1, join):
            group = fs[i: i + join]
            text = " ".join(" ".join(open(f[:-4] + ".txt").read().split()[2:]) for f in group)
            name = os.path.basename(speaker) + "/" + "+".join(os.path.basename(f)[:-4] for f in group)
            out.append((i, name, np.concatenate([read_wav(f) for f in group]), words(text)))
    return [c[1:] for c in sorted(out, key=lambda c: c[0])]


def margins(samples, front, end):
    n_c = math.ceil(samples / 320)
    return (n_c + front, N_CTX - end) if n_c + front < N_CTX - end else None


def plan(which, samples, stem, pos):
    """{name: input of the first block}"""
    n_c = math.ceil(samples / 320)
    cut = lambda f, e: prune(stem, pos, margins(samples, f, e))
    out = {"full": stem + pos}
    if which == "grid":
        for f in GRID:
            for e in GRID:
                out[f"{f}+{e}"] = cut(f, e)
    if which in ("grid", "short", "zeros"):
        for f, e in ((0, 0), (100, 0), (0, 100), (50, 50), (25, 25)):
            out[f"{f}+{e}"] = cut(f, e)
        mid = list(range(0, n_c)) + list(range(m := (n_c + N_CTX) // 2 - 50, m + 100))
        out["middle 100"] = stem[:, mid] + pos[mid]
        kept = list(range(0, n_c + 50)) + list(range(N_CTX - 50, N_CTX))
        out["50+50 renumbered"] = stem[:, kept] + pos[: n_c + 100]
    if which == "grid":
        out["128+0"] = cut(128, 0)
        same = stem[:, kept].clone()
        same[:, -1] = stem[:, 1000]  # the last row differs a little from the rest of the padding
        out["50+50 last row plain"] = same + pos[kept]
    if which in ("strategies", "grid"):
        for k in (10, 25, 50, 100):
            out[f"fixed {k}"] = prune(stem, pos, fixed_margin(samples, k))
        for p in (0.05, 0.1, 0.2, 0.4):
            out[f"percent {p}"] = prune(stem, pos, percent_kept(samples, p))
    return out


def main(weights, timit, model, which, path, part="0/1", join="1"):
    torch.set_num_threads(int(os.environ.get("OMP_NUM_THREADS", 1)))
    m, (i, n) = Whisper(weights, model), map(int, part.split("/"))
    done = {json.loads(l)["clip"] for l in open(path)} if os.path.exists(path) else set()
    for name, audio, ref in clips(timit, int(join))[i::n]:
        if name in done:
            continue
        mel = log_mel(audio)
        if which == "zeros":
            mel[:, len(audio) // 160:] = 0
        stem = m.stem(mel)
        inputs = plan(which, len(audio), stem, m.pos)
        enc = {k: m.blocks(x) for k, x in inputs.items()}
        full = m.greedy([enc["full"]])[0]
        rest = sorted((k for k in enc if k != "full"), key=lambda k: enc[k].shape[1])
        ids, size = {"full": full}, 24
        for j in range(0, len(rest), size):
            ids.update(zip(rest[j: j + size], m.greedy([enc[k] for k in rest[j: j + size]])))
        row = {"clip": name, "seconds": round(len(audio) / 16000, 3), "words": len(ref), "cuts": {}}
        for k, t in ids.items():
            text = m.text(t)
            row["cuts"][k] = {"kept": enc[k].shape[1], "errors": word_errors(ref, words(text)), "tokens": len(t),
                              "ended": len(t) < 224, "end": round(m.end_probability(enc[k], full), 4), "text": text}
        with open(path, "a") as f:
            f.write(json.dumps(row) + "\n")


if __name__ == "__main__":
    main(*sys.argv[1:])
