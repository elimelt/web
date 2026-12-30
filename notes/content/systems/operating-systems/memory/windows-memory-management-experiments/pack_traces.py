"""pack_traces.py: turn lackey_epochs output into the figure's packed traces.

For each trace: merge every GROUP consecutive 250,000-access epochs into one
(union of pages; a page is written if written in any), renumber pages in order
of first touch (address order within the first epoch that touches them), flag
a page as image-backed code if an instruction fetch touched it in that first
epoch, then pack.

Usage: python3 -I pack_traces.py OUTDIR name=file.ep:GROUP ...
Writes OUTDIR/traces.packed.json, which make_lunch.py and the figure's test
unpack, and prints a summary.
"""
import base64
import json
import os
import sys


def read_ep(path, group):
    epochs = {}
    for line in open(path):
        parts = line.split()
        if len(parts) != 3:
            continue
        e, page, f = int(parts[0]), int(parts[1], 16), int(parts[2])
        g = e // group
        d = epochs.setdefault(g, {})
        d[page] = d.get(page, 0) | f
    return [epochs[g] for g in sorted(epochs)]


def renumber(epochs):
    ids, code = {}, []
    out_e, out_w = [], []
    for d in epochs:
        for page in sorted(d):
            if page not in ids:
                ids[page] = len(ids)
                code.append(1 if d[page] & 1 else 0)
        pairs = sorted((ids[p], 1 if f & 2 else 0) for p, f in d.items())
        out_e.append([p for p, _ in pairs])
        out_w.append([w for _, w in pairs])
    return {"pages": len(ids), "epochs": out_e, "writes": out_w, "code": code}


def varint(v, out):
    while v >= 0x80:
        out.append((v & 0x7F) | 0x80)
        v >>= 7
    out.append(v)


def bits(xs):
    b = bytearray((len(xs) + 7) // 8)
    for i, x in enumerate(xs):
        if x:
            b[i >> 3] |= 1 << (i & 7)
    return base64.b64encode(bytes(b)).decode()


def pack(t):
    buf, wflat = bytearray(), []
    for ids, ws in zip(t["epochs"], t["writes"]):
        varint(len(ids), buf)
        prev = -1
        for p in ids:
            varint(p - prev - 1, buf)
            prev = p
        wflat += ws
    return {"pages": t["pages"], "epochs": len(t["epochs"]),
            "ids": base64.b64encode(bytes(buf)).decode(), "w": bits(wflat), "code": bits(t["code"])}


def main():
    outdir = sys.argv[1]
    packed, summary = {}, {}
    for spec in sys.argv[2:]:
        name, rest = spec.split("=")
        path, group = rest.split(":")
        t = renumber(read_ep(path, int(group)))
        packed[name] = pack(t)
        n = sum(len(e) for e in t["epochs"])
        summary[name] = {"pages": t["pages"], "epochs": len(t["epochs"]), "entries": n,
                         "accesses_per_epoch": 250000 * int(group),
                         "code_pages": sum(t["code"]),
                         "written_pages": len({p for ids, ws in zip(t["epochs"], t["writes"]) for p, w in zip(ids, ws) if w}),
                         "mean_pages_per_epoch": round(n / len(t["epochs"]), 1),
                         "packed_bytes": len(packed[name]["ids"]) + len(packed[name]["w"]) + len(packed[name]["code"])}
    os.makedirs(outdir, exist_ok=True)
    with open(os.path.join(outdir, "traces.packed.json"), "w") as f:
        json.dump(packed, f, indent=1)
        f.write("\n")
    json.dump(summary, sys.stdout, indent=1)


if __name__ == "__main__":
    main()
