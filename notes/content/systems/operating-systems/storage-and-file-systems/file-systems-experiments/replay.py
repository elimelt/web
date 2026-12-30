#!/usr/bin/env python3
"""replay.py OUT NAME [torn]: builds every disk that a power cut could leave at any moment of a recorded save, mounts it
with the running kernel (so the real journal recovery runs) and reads the files back. Run as root, in `unshare -m`.

The rule: a write that was followed by a flush is on the disk. Of the writes since the last flush, any
combination may be. Data requests are split into 4 KiB blocks, a request to the journal counts as one, and so
does the commit block. With `torn`, journal requests are split into blocks too, and the commit block into its
512-byte sectors. Writes OUT/NAME/cuts.json (or torn.json)."""
import hashlib, itertools, json, os, re, struct, subprocess, sys
out, name = sys.argv[1:3]; torn = "torn" in sys.argv
d = f"{out}/{name}"; mnt = f"/tmp/cut-{name}"; img = f"/dev/shm/cut-{name}.img"
os.makedirs(mnt, exist_ok=True)
run = lambda *a: subprocess.run(a, capture_output=True, text=True)
raw, times = open(f"{d}/log", "rb").read(), json.load(open(f"{d}/times.json"))
base = open(f"{d}/base", "rb").read()
B = 4096

# What each block of this file system is for.
info = run("dumpe2fs", f"{d}/base").stdout
one = lambda p: int(re.search(p, info).group(1))
ino_tab = one(r"Inode table at (\d+)")
WHERE = {0: "superblock", 1: "group descriptors", one(r"Block bitmap at (\d+)"): "block bitmap", one(r"Inode bitmap at (\d+)"): "inode bitmap"}
home = run("debugfs", "-R", "blocks /d", f"{d}/base").stdout.split()
WHERE |= {int(b): "directory" for b in home}
log_blocks = set(map(int, run("debugfs", "-R", "blocks <8>", f"{d}/base").stdout.split())) if "has_journal" in info else set()
def name_of(b):
    if b in WHERE: return WHERE[b]
    return "inodes" if ino_tab <= b < ino_tab + 400 else f"block {b}"
def journal(data):
    """What the journal blocks of one request are, from their own headers."""
    magic, kind, seq = struct.unpack_from(">III", data)
    if magic != 0xC03B3998: return None
    return {1: "descriptor", 2: "commit", 4: "journal superblock", 5: "revoke"}[kind]
def tags(data):
    """The home addresses that a descriptor block lists (checksum v3 tags of 16 bytes, uuid after the first)."""
    r, at = [], 12
    while True:
        nr, flags, hi, _ = struct.unpack_from(">IIII", data, at); r.append(nr); at += 16
        if not flags & 2: at += 16
        if flags & 8: return r

def runs(b):
    return " ".join(f"{c}{len(list(g))}" for c, g in itertools.groupby(b.replace(b"\0", b"0").decode("latin1"))) or "empty"
seen = {}
def look(changes):
    """`changes` maps a sector number to its 512 bytes, for each sector that differs from the disk before the save."""
    k = frozenset((s, hashlib.md5(x).digest()) for s, x in changes.items())
    if k in seen: return seen[k]
    with open(img, "wb") as f:
        f.write(base)
        for s, x in changes.items(): f.seek(s * 512); f.write(x)
    fsck = run("e2fsck", "-fn", img) if name.startswith("append") else None
    m = run("mount", "-o", "loop", img, mnt)
    if m.returncode: raise SystemExit(m.stderr)
    r = {f: runs(open(f"{mnt}/d/{f}", "rb").read()) for f in sorted(os.listdir(f"{mnt}/d")) if f != "other"}
    run("umount", mnt)
    if fsck: r["fsck"] = "clean" if fsck.returncode == 0 else [l for l in fsck.stdout.splitlines() if l and not re.match(r"Pass|e2fsck|Fix|\*\*\*|.*WARNING|.*files \(", l)][:3]
    seen[k] = r
    return r

landed, pending, rows, at, t0, going = {}, [], [], 512, None, False
def put(onto, off, data):
    for i in range(0, len(data), 512):
        x = data[i:i + 512]
        if x == base[off + i:off + i + 512]: onto.pop((off + i) // 512, None)
        else: onto[(off + i) // 512] = x
def states():
    r = {}
    for k in range(1 << len(pending)):
        disk = dict(landed)
        for i, (off, data) in enumerate(pending):
            if k >> i & 1: put(disk, off, data)
        r["".join(str(k >> i & 1) for i in range(len(pending)))] = look(disk)
    return r
for t in times:
    s, n, fl, _ = struct.unpack_from("<QQQQ", raw, at); data = raw[at + 512:at + 512 + n * 512]; at += 512 + n * 512
    if data[:5] == b"MARK ":
        what = data[5:60].rstrip(b"\0").decode()
        if what == "start": t0, going = t, True
        if what == "end": break
        rows.append(dict(t=round(t - t0, 3), call=what)); continue
    off, sec = s * 512, 512
    parts = []
    if n:
        kind = journal(data)
        blocks = [(off + i, data[i:i + B]) for i in range(0, len(data), B)]
        if kind is None and off // B not in log_blocks:   # not in the journal: the text, or a block written home
            parts = [(p, x, "text" if x[:1] == b"N" else name_of(p // B)) for p, x in blocks]
        elif kind == "commit":
            what = [name_of(b) for b in last_tags]
            parts = [(off + i, data[i:i + sec], f"commit sector {i // sec}") for i in range(0, B, sec)] if torn else [(off, data, "commit")]
        elif kind == "journal superblock": parts = [(off, data, kind)]
        else:
            if kind == "descriptor": last_tags = tags(data)
            parts = [(p, x, "journal block") for p, x in blocks] if torn else [(off, data, "journal")]
    if fl & 1:
        for o, x in pending: put(landed, o, x)
        pending = []
    if not going:
        for o, x, _ in parts: put(landed, o, x)
        continue
    if fl & 1 and not n: rows.append(dict(t=round(t - t0, 3), flush=1, after=states())); continue
    if torn:
        pending += [(o, x) for o, x, _ in parts]
        assert len(pending) <= 14, len(pending)
        rows.append(dict(t=round(t - t0, 3), what=parts[0][2], units=len(parts), after=states()))
    else:
        for o, x, w in parts:
            pending.append((o, x))
            rows.append(dict(t=round(t - t0, 3), block=o // B, blocks=len(x) // B, what=w, holds=[name_of(b) for b in tags(x)] if x[:8] == bytes.fromhex("c03b399800000001") else None, after=states()))
os.path.exists(img) and os.unlink(img)
os.rmdir(mnt)
json.dump(rows, open(f"{d}/{'torn' if torn else 'cuts'}.json", "w"))
for r in rows:
    if "call" in r: print(f"{r['t']:7.3f}  {r['call']}"); continue
    print(f"{r['t']:7.3f}    ", "FLUSH" if "flush" in r else f"{r['what']} @{r.get('block', '')}+{r.get('blocks', r.get('units'))} {r.get('holds') or ''}")
    for v in sorted({json.dumps(v) for v in r["after"].values()}): print("               ", sum(json.dumps(x) == v for x in r["after"].values()), v)
