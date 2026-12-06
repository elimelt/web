#!/usr/bin/env python3
"""Build the inode-map test fixture from real ext2 and ext4 images.

Block maps: an ext2 image (no extents) is loop-mounted and the kernel writes a
sparse file with one 4 KiB block at each test logical block. After unmount,
this script reads the image's raw bytes, walks the inode's i_block array and
its indirect blocks in order, and records for each test block the slot index
taken at each level and the physical block reached. The kernel's own answer
(FIEMAP via filefrag, taken while mounted) is recorded beside it.

Extents: on an ext4 image the kernel writes files with n extents (one block
every other block, so each written block is its own extent), and debugfs
reports the extent tree's depth and the number of tree blocks.

Run as root: python3 mapping_fixture.py WORKDIR OUT.json"""
import json, os, re, struct, subprocess, sys
W = sys.argv[1]; OUT = sys.argv[2]
MNT = f"{W}/fixmnt"; os.makedirs(MNT, exist_ok=True)
def sh(c): return subprocess.run(c, shell=True, check=True, capture_output=True, text=True).stdout
TESTS = [0, 5, 11, 12, 500, 1035, 1036, 1037, 2059, 2060, 300000, 1049611, 1049612, 1049613, 2000000, 5000000]

def blockmap_image(bs):
    img = f"{W}/ext2-{bs}.img"
    sh(f"rm -f {img} && truncate -s 64M {img} && mkfs.ext2 -q -F -b {bs} -I 256 {img}")
    sh(f"mount -o loop -t ext2 {img} {MNT}")
    f = f"{MNT}/sparse"
    P = bs // 4
    maxb = 12 + P + P * P + P ** 3
    tests = [t for t in TESTS if t < maxb]
    with open(f, "wb") as fh:
        for t in tests:
            fh.seek(t * bs); fh.write(bytes([t % 251 + 1]) * bs)
    os.sync()
    ino = os.stat(f).st_ino
    # kernel's mapping through FIEMAP (filefrag -v -b<bs> reports in units of bs)
    kern = {}
    for line in sh(f"filefrag -v -b{bs} {f}").splitlines():
        m = re.match(r"\s*\d+:\s+(\d+)\.\.\s*(\d+):\s+(\d+)\.\.\s*(\d+):", line)
        if m:
            l0, l1, p0 = int(m[1]), int(m[2]), int(m[3])
            for l in range(l0, l1 + 1): kern[l] = p0 + (l - l0)
    sh(f"umount {MNT}")
    raw = open(img, "rb").read()
    sb = raw[1024:2048]
    ipg = struct.unpack_from("<I", sb, 40)[0]; isz = struct.unpack_from("<H", sb, 88)[0]
    first = struct.unpack_from("<I", sb, 20)[0]
    gdt = (first + 1) * bs
    grp, idx = (ino - 1) // ipg, (ino - 1) % ipg
    itab = struct.unpack_from("<I", raw, gdt + grp * 32 + 8)[0]
    inode = raw[itab * bs + idx * isz: itab * bs + (idx + 1) * isz]
    iblock = list(struct.unpack_from("<15I", inode, 40))
    def ptrs(b): return list(struct.unpack_from(f"<{P}I", raw, b * bs))
    # In-order walk over the tree; a zero pointer is a hole covering its subtree.
    found = {}
    def walk(block, level, path, base, mapping):
        # level: number of indirect levels below this pointer array
        span = P ** level
        for i, p in enumerate(block):
            lo = base + i * span
            if p == 0: continue
            if level == 0:
                found[lo] = (path + [i], mapping + [p])
            else:
                walk(ptrs(p), level - 1, path + [i], lo, mapping + [p])
    for i in range(12):
        if iblock[i]: found[i] = ([i], [iblock[i]])
    base = 12
    for slot, lev in ((12, 0), (13, 1), (14, 2)):
        if iblock[slot]: walk(ptrs(iblock[slot]), lev, [slot], base, [iblock[slot]])
        base += P ** (lev + 1)
    cases = []
    for t in tests:
        path, phys = found[t]
        assert phys[-1] == kern[t], (t, phys, kern.get(t))
        assert raw[phys[-1] * bs] == t % 251 + 1
        cases.append(dict(logical=t, slots=path, chain=phys, kernel_physical=kern[t]))
    assert sorted(found) == tests, (sorted(found), tests)
    os.unlink(img)
    return cases

def extent_image():
    img = f"{W}/ext4.img"
    sh(f"rm -f {img} && truncate -s 256M {img} && mkfs.ext4 -q -F -b 4096 {img}")
    sh(f"mount -o loop {img} {MNT}")
    ns = [1, 4, 5, 340, 341, 1360, 1361, 1700, 3000]
    for n in ns:
        with open(f"{MNT}/e{n}", "wb") as fh:
            for k in range(n):
                fh.seek(2 * k * 4096); fh.write(b"z" * 4096)
                if k % 64 == 63: fh.flush(); os.fsync(fh.fileno())
    os.sync()
    sh(f"umount {MNT}")
    cases = []
    for n in ns:
        name = f"e{n}"
        out = sh(f"debugfs -R 'ex /{name}' {img}")
        rx = re.compile(r"^\s*(\d+)/\s*(\d+)\s+(\d+)/\s*(\d+)\s+(\d+)\s*-\s*(\d+)\s+(\d+)(?:\s*-\s*(\d+))?\s+(\d+)")
        rows = [m for m in map(rx.match, out.splitlines()) if m]
        depth = int(rows[0][2])
        leaves = [m for m in rows if int(m[1]) == depth]
        # every index entry (a row above the leaf level) points to one tree block
        cases.append(dict(file=name, extents=len(leaves), depth=depth,
                          tree_blocks=sum(1 for m in rows if int(m[1]) < depth),
                          leaf_blocks=sum(1 for m in rows if int(m[1]) == depth - 1) if depth else 0,
                          max_len=max(int(m[9]) for m in leaves)))
    os.unlink(img)
    return cases

def dense_meta(bs, ns, size):
    """Pointer blocks of fully written files, from st_blocks (512-byte units,
    which count indirect blocks as well as data blocks)."""
    img = f"{W}/dense-{bs}.img"
    sh(f"rm -f {img} && truncate -s {size} {img} && mkfs.ext2 -q -F -b {bs} -I 256 {img}")
    sh(f"mount -o loop -t ext2 {img} {MNT}")
    out = []
    for n in ns:
        f = f"{MNT}/d{n}"
        with open(f, "wb") as fh: fh.write(b"d" * (n * bs))
        os.sync()
        out.append(dict(blocks=n, pointer_blocks=os.stat(f).st_blocks * 512 // bs - n))
        os.unlink(f)
    sh(f"umount {MNT}"); os.unlink(img)
    return out

res = dict(dense_4096=dense_meta(4096, [1, 12, 13, 1036, 1037, 2060, 2061, 30000], "160M"),
           dense_1024=dense_meta(1024, [12, 13, 268, 269, 524, 525, 30000, 65804, 65805], "96M"),
blockmap_4096=blockmap_image(4096), blockmap_1024=blockmap_image(1024), extents=extent_image(),
           tools=sh("mke2fs -V 2>&1 | head -1").strip(), kernel=os.uname().release)
json.dump(res, open(OUT, "w"), indent=1)
print(json.dumps(res["extents"], indent=0))
