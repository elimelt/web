"""Run the encoder of Switch-Base (64 experts) on the note's four texts twice, plain and with
T5's gaps, and save the expert that every token picks. Padding is left out.

The windows are drawn as in ../mixture-of-experts/collect.py, so the plain picks can be compared
with the ones recorded there.
usage: python record_gapped.py CKPT_NPY SENTENCEPIECE GO_WEBSITE TINYSHAKESPEARE MATH_NOTES
CKPT_NPY: one .npy per parameter of the T5X checkpoint, named as there without "target."."""
import base64, glob, json, os, pathlib, re, sys, types
import numpy as np, sentencepiece as spm

HERE = pathlib.Path(__file__).parent
sys.path[:0] = [str(HERE.parent / "mixture-of-experts"), str(HERE.parent / "quantization")]
# Weights are mapped from disk, one expert at a time, so this runs in about 1 GB.
sys.modules["ckpt"] = types.SimpleNamespace(
    load=lambda d, dt=None: {f[:-4]: np.load(f"{d}/{f}", mmap_mode="r") for f in sorted(os.listdir(d)) if f.endswith("kernel.npy") or f.endswith(("scale.npy", "embedding.npy"))})
from prep_text import clean_markdown
from switch import Switch
from validate_lib import corrupt

ck, model, go, shakes, math = sys.argv[1:]
WIN, PER = 255, 32
sp = spm.SentencePieceProcessor(model_file=model)


def prose():
    for p in sorted(glob.glob(f"{go}/_content/blog/*.md")):
        paras = clean_markdown(open(p).read())
        if sum(len(x.split()) for x in paras) >= 300: yield " ".join(paras)


def code():
    for p in sorted(glob.glob(f"{go}/**/*.go", recursive=True)):
        t = open(p).read()
        if len(t) > 3000: yield t


def shakespeare():
    t = open(shakes).read()
    for k in range(0, len(t), 20000): yield t[k:k + 20000]


def maths():
    for p in sorted(glob.glob(f"{math}/**/*.md", recursive=True)):
        t = re.sub(r"\A---\n.*?\n---\n", "", open(p).read(), flags=re.S)
        if t.count("$") > 40: yield t


rng = np.random.default_rng(2026)
windows = {}
for name, texts in (("prose", prose), ("code", code), ("shakespeare", shakespeare), ("math", maths)):
    cand = []
    for t in texts():
        ids = sp.encode(t)
        cand += [ids[s:s + WIN] for s in range(0, len(ids) - WIN + 1, WIN)]
    windows[name] = [cand[i] for i in sorted(rng.choice(len(cand), PER, replace=False))]
    print(name, len(cand), "windows to draw from", flush=True)

m = Switch(ck)
gaps = np.random.default_rng(5)
out = {"model": "Switch-Base, 64 experts", "first half": {"plain": {}, "gapped": {}}, "plain": {}, "gapped": {}}
for name, w in windows.items():
    for form in ("plain", "gapped"):
        rows = [x + [1] if form == "plain" else corrupt(x, gaps)[0] for x in w]
        L = max(map(len, rows))
        ids, on = np.zeros((PER, L), np.int64), np.zeros((PER, L), bool)
        for k, r in enumerate(rows): ids[k, :len(r)], on[k, :len(r)] = r, True
        m.routes = {}
        m.encode(ids, None if form == "plain" else on)
        out["first half"][form][name] = sum(len(r) for r in rows[:PER // 2])
        out[form][name] = {str(b): base64.b64encode(m.routes[f"enc.{b - 1}"][0].argmax(1)[on.ravel()].astype(np.uint8).tobytes()).decode() for b in (2, 8, 12)}
        print(name, form, on.sum(), "tokens", flush=True)
(HERE / "picks.json").write_text(json.dumps(out, separators=(",", ":")) + "\n")
