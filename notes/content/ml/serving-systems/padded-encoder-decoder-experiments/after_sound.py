"""Encode the whole window, then show the decoder only the sound and some positions after it.

  python after_sound.py WEIGHTS TIMIT MODEL [part/parts]

Prints how many transcripts ran on for each number of positions. The parts of the recorded run are added up in
results/after_sound-tiny.en.json.
"""
import math, sys
import torch
from cuts import clips
from whisper_torch import Whisper, log_mel, words


def main(weights, timit, model, part="0/1"):
    torch.set_num_threads(1)
    m, (i, n), out, count = Whisper(weights, model), map(int, part.split("/")), {}, 0
    for _, audio, ref in clips(timit)[i::n]:
        y, n_c, count = m.blocks(m.stem(log_mel(audio)) + m.pos), math.ceil(len(audio) / 320), count + 1
        for k in (50, 100, 200, 400, 800):
            hyp = words(m.text(m.greedy([y[:, : n_c + k]])[0]))
            out[k] = out.get(k, 0) + (len(hyp) > 2 * len(ref))
    print(count, out)


if __name__ == "__main__":
    main(*sys.argv[1:])
