"""Does another stopping rule rescue a cut that lost the end of the window?  (tiny.en, 160 sentences)

  python stops.py WEIGHTS TIMIT MODEL OUT.jsonl [part/parts]

Three decoders over the same cuts:
  greedy      stop at the end token only (the note's decoder)
  stamps      openai/whisper's timestamp rules, stop at the end token only
  clip end    the same, and stop at a timestamp within a second of the clip's end, as whisper.cpp does:
              v1.5.4, whisper.cpp:5470, `has_ts && seek + seek_delta + 100 >= seek_end`
  retry       greedy, then openai/whisper's fallback: if the text compresses more than 2.4 times or the mean
              log-probability is under -1, sample five at temperature 0.2, 0.4, ... 1.0 and keep the likeliest
              (on every fourth sentence, since a retry writes thousands of tokens; one part of the
              recorded run had it on for all of its 53, so the results have 80)
`context 128` is whisper.cpp's audio_ctx: the spectrogram itself is cut 128 positions after the sound.
"""
import json, math, os, sys, zlib
import torch
from cuts import clips, margins
from pruner import prune
from whisper_torch import EOT, NO_TS, SOT, SPACE, TS0, Whisper, log_mel, word_errors, words


def decode(m, y, stamps=False, clip=None, temperature=0.0, n=1, limit=224, rng=None):
    """-> (token lists, mean log-probabilities). One encoder output, n samples."""
    kv = [(k.expand(n, -1, -1, -1), v.expand(n, -1, -1, -1)) for k, v in m.cross_kv(y)]
    st, t = m.start(kv), torch.tensor([[SOT] if stamps else [SOT, NO_TS]] * n)
    out, score, open_ = [[] for _ in range(n)], [0.0] * n, [True] * n
    while any(open_) and len(max(out, key=len)) < limit:
        l = m.step(st, t)[:, -1]
        l[:, m.never] = -torch.inf
        if not stamps:
            l[:, TS0:] = -torch.inf
        for b in range(n):
            if not out[b]:
                l[b, [SPACE, EOT]] = -torch.inf
            if stamps:
                rules(l[b], out[b])
        p = torch.log_softmax(l, -1)
        nxt = l.argmax(-1) if temperature == 0 else torch.multinomial(torch.softmax(l / temperature, -1), 1, generator=rng)[:, 0]
        for b in range(n):
            if not open_[b]:
                continue
            i = int(nxt[b])
            score[b] += float(p[b, i])
            if i == EOT:
                open_[b] = False
                continue
            out[b].append(i)
            if clip and i > TS0 and (i - TS0) * 0.02 + 1 >= clip:
                open_[b] = False
        t = nxt[:, None]
    return out, [s / (len(o) + 1) for s, o in zip(score, out)]


def rules(l, seq):
    """ApplyTimestampRules of openai/whisper, decoding.py"""
    last = len(seq) > 0 and seq[-1] >= TS0
    before = len(seq) < 2 or seq[-2] >= TS0
    if last:
        l[TS0:] = -torch.inf if before else l[TS0:]
        if not before:
            l[:EOT] = -torch.inf
    seen = [i for i in seq if i >= TS0]
    if seen:
        l[TS0: seen[-1] + (0 if last and not before else 1)] = -torch.inf
    if not seq:
        l[:TS0] = -torch.inf
        l[TS0 + 51:] = -torch.inf
    p = torch.log_softmax(l, -1)
    if torch.logsumexp(p[TS0:], 0) > p[:TS0].max():
        l[:TS0] = -torch.inf


def bad(text, score):
    b = text.encode()
    return len(b) / len(zlib.compress(b)) > 2.4 or score < -1


def main(weights, timit, model, path, part="0/1"):
    torch.set_num_threads(int(os.environ.get("OMP_NUM_THREADS", 1)))
    m, (i, n), rng = Whisper(weights, model), map(int, part.split("/")), torch.Generator().manual_seed(0)
    for c, (name, audio, ref) in enumerate(clips(timit)):
        if c % n != i:
            continue
        mel, s, sec = log_mel(audio), len(audio), len(audio) / 16000
        stem, n_c = m.stem(mel), math.ceil(s / 320)
        x = {"full": stem + m.pos, "context 128": m.stem(mel[:, : 2 * (n_c + 128)]) + m.pos[: n_c + 128]}
        x |= {f"{f}+{e}": prune(stem, m.pos, margins(s, f, e)) for f, e in ((0, 0), (100, 0), (50, 50))}
        x["0+0 last positions"] = stem[:, :n_c] + m.pos[-n_c:]
        row = {"clip": name, "words": len(ref), "cuts": {}}
        for k, inp in x.items():
            y, r = m.blocks(inp), {}
            put = lambda way, ids, wrote: r.update({way: {"errors": word_errors(ref, words(m.text(ids))), "hyp": len(words(m.text(ids))), "wrote": wrote}})
            (g,), (sc,) = decode(m, y)
            put("greedy", g, len(g))
            (a,), _ = decode(m, y, stamps=True)
            put("stamps", a, len(a))
            (a,), _ = decode(m, y, stamps=True, clip=sec)
            put("clip end", a, len(a))
            wrote, T = len(g), 0.0
            if c % 4:
                row["cuts"][k] = r
                continue
            while bad(m.text(g), sc) and T < 0.99:
                T += 0.2
                gs, scs = decode(m, y, temperature=T, n=5, rng=rng)
                wrote += sum(map(len, gs))
                b = max(range(5), key=lambda j: scs[j])
                g, sc = gs[b], scs[b]
            put("retry", g, wrote)
            r["retry"]["temperature"] = round(T, 1)
            row["cuts"][k] = r
        with open(path, "a") as f:
            f.write(json.dumps(row) + "\n")


if __name__ == "__main__":
    main(*sys.argv[1:])
