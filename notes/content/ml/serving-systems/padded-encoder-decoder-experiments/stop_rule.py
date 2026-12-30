"""Timestamps, and whisper.cpp's stop at the end of the recording, on a window cut 128 positions after the sound.

  python stop_rule.py WEIGHTS TIMIT MODEL [part/parts]

"1 s" stops at a timestamp within a second of the end, whisper.cpp's rule in v1.5.4; "0.1 s" within a tenth, its rule
in v1.9.0 (src/whisper.cpp:7390). Prints how many transcripts ran on. The parts of the recorded run
are added up in results/stop_rule-tiny.en.json.
"""
import math, sys
import torch
from cuts import clips
from stops import decode
from whisper_torch import Whisper, log_mel, words


def main(weights, timit, model, part="0/1"):
    torch.set_num_threads(1)
    m, (i, n), out, count = Whisper(weights, model), map(int, part.split("/")), {"none": 0, "1 s": 0, "0.1 s": 0}, 0
    for _, audio, ref in clips(timit)[i::n]:
        n_c, end, count = math.ceil(len(audio) / 320), len(audio) / 16000, count + 1
        y = m.blocks(m.stem(log_mel(audio)[:, : 2 * (n_c + 128)]) + m.pos[: n_c + 128])
        # decode() allows one second; moving the end 0.9 s on leaves a tenth
        for rule, clip in (("none", None), ("1 s", end), ("0.1 s", end + 0.9)):
            (ids,), _ = decode(m, y, stamps=True, clip=clip)
            out[rule] += len(words(m.text(ids))) > 2 * len(ref)
    print(count, out)


if __name__ == "__main__":
    main(*sys.argv[1:])
