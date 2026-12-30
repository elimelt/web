"""One cut for a whole batch: short sentences that keep more of their own padding to match a longer one.

  python batched.py WEIGHTS TIMIT MODEL OUT.json SECONDS...

Each sentence is cut as if the longest recording in its batch had SECONDS of sound: the first 50 x SECONDS + 50 positions
stay, and the last 50. Counts the transcripts that run on.
"""
import json, os, sys
import torch
from cuts import clips
from pruner import fixed_margin, prune
from whisper_torch import Whisper, log_mel, word_errors, words


def main(weights, timit, model, path, *longest):
    torch.set_num_threads(int(os.environ.get("OMP_NUM_THREADS", 1)))
    m, out = Whisper(weights, model), {}
    for name, audio, ref in clips(timit):
        stem = m.stem(log_mel(audio))
        for s in map(int, longest):
            hyp = words(m.text(m.greedy([m.blocks(prune(stem, m.pos, fixed_margin(16000 * s)))])[0]))
            r = out.setdefault(s, {"clips": 0, "words": 0, "errors": 0, "ran_on": 0})
            r["clips"] += 1
            r["words"] += len(ref)
            r["errors"] += word_errors(ref, hyp)
            r["ran_on"] += len(hyp) > 2 * len(ref)
        json.dump(out, open(path, "w"), indent=1)
    print(out)


if __name__ == "__main__":
    main(*sys.argv[1:])
