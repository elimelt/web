"""Independent reference for the torn page figure (plugins/mdx/src/components/torn-page-fpw).

Rebuilds the simplified PostgreSQL heap page, the transaction's WAL records,
PostgreSQL's page checksum (checksum_impl.h) and recovery with and without
full-page writes, then runs recovery for all 2^16 tears of the page write.
Prints the JSON fixture used by plugins/mdx/test/torn-page-fpw.test.mjs.

  python3 torn_page_model.py                      # fixture without pageinspect values
  python3 torn_page_model.py --pageinspect HOST PORT   # also ask a PostgreSQL 16 server
                                                  # with pageinspect for page_checksum()
"""
import hashlib
import json
import struct
import subprocess
import sys

import numpy as np

BLCKSZ, SECTOR = 8192, 512
SECTORS = BLCKSZ // SECTOR
HEADER, TUPLE_HEADER, ROW_DATA = 24, 24, 248
TUPLE_LEN = TUPLE_HEADER + ROW_DATA
ROWS, DELETED, XID, FROM, TO, AMOUNT = 29, [2, 6, 9, 13, 17, 20, 23, 26, 28], 1000, 5, 12, 10
CHECKPOINT_LSN = 0x3000028
LP_NORMAL, LP_DEAD = 1, 3

BASE = [
    0x5B1F36E9, 0xB8525960, 0x02AB50AA, 0x1DE66D2A, 0x79FF467A, 0x9BB9F8A3, 0x217E7CD2, 0x83E13D2C,
    0xF8D4474F, 0xE39EB970, 0x42C6AE16, 0x993216FA, 0x7B093B5D, 0x98DAFF3C, 0xF718902A, 0x0B1C9CDB,
    0xE58F764B, 0x187636BC, 0x5D7B3BB1, 0xE73DE7DE, 0x92BEC979, 0xCCA6C0B2, 0x304A0979, 0x85AA43D4,
    0x783125BB, 0x6CA8EAA2, 0xE407EAC6, 0x4B5CFC3E, 0x9FBF8C76, 0x15CA20BE, 0xF2CA9FD3, 0x959BD756,
]


def align(n):
    return (n + 7) & ~7


def checksum_words(words):
    """words: uint32 array of shape (pages, 2048), pd_checksum already zeroed. Returns checksums."""
    sums = np.tile(np.array(BASE, dtype=np.uint64), (words.shape[0], 1))
    w = words.reshape(words.shape[0], 64, 32).astype(np.uint64)
    mask = np.uint64(0xFFFFFFFF)

    def comp(s, v):
        t = (s ^ v) & mask
        return ((t * np.uint64(16777619)) & mask) ^ (t >> np.uint64(17))

    for i in range(64):
        sums = comp(sums, w[:, i, :])
    for _ in range(2):
        sums = comp(sums, np.uint64(0))
    res = np.bitwise_xor.reduce(sums, axis=1)  # blkno 0
    return (res % np.uint64(65535) + np.uint64(1)).astype(np.int64)


def checksum(page):
    w = np.frombuffer(bytes(page), dtype="<u4").copy()
    w[2] &= 0xFFFF0000
    return int(checksum_words(w[None, :])[0])


def get_lp(p, o):
    (w,) = struct.unpack_from("<I", p, HEADER + 4 * (o - 1))
    return w & 0x7FFF, (w >> 15) & 3, (w >> 17) & 0x7FFF


def set_lp(p, o, off, flags, ln):
    struct.pack_into("<I", p, HEADER + 4 * (o - 1), (off & 0x7FFF) | (flags << 15) | (ln << 17))


def lower(p):
    return struct.unpack_from("<H", p, 12)[0]


def upper(p):
    return struct.unpack_from("<H", p, 14)[0]


def add_item(p, o, tup):
    up = upper(p) - align(len(tup))
    p[up:up + len(tup)] = tup
    set_lp(p, o, up, LP_NORMAL, len(tup))
    struct.pack_into("<HH", p, 12, max(lower(p), HEADER + 4 * o), up)


def tuple_bytes(acct, balance, xmin, xmax, infomask, offnum):
    t = bytearray(TUPLE_LEN)
    struct.pack_into("<II", t, 0, xmin, xmax)
    struct.pack_into("<H", t, 16, offnum)
    struct.pack_into("<HHB", t, 18, 2, infomask, TUPLE_HEADER)
    struct.pack_into("<II", t, 24, acct, balance)
    text = f"account {acct:02d} v{xmin} ".encode()
    for i in range(ROW_DATA - 8):
        t[32 + i] = text[i % len(text)]
    return t


def set_lsn(p, lsn):
    struct.pack_into("<II", p, 0, 0, lsn)


def page_lsn(p):
    return struct.unpack_from("<I", p, 4)[0]


def old_page():
    p = bytearray(BLCKSZ)
    struct.pack_into("<HHHH", p, 12, HEADER, BLCKSZ, BLCKSZ, BLCKSZ | 4)
    for acct in range(1, ROWS + 1):
        dead = acct in DELETED
        add_item(p, acct, tuple_bytes(acct, 100 * acct, 500 + acct, 900 + acct if dead else 0, 0x0500 if dead else 0x0900, acct))
    set_lsn(p, CHECKPOINT_LSN - 0x2A0)
    struct.pack_into("<H", p, 8, checksum(p))
    return p


def records():
    base = old_page()
    a_off = get_lp(base, FROM)[0]
    b_off = get_lp(base, TO)[0]
    a = struct.unpack_from("<II", base, a_off + 24)
    b = struct.unpack_from("<II", base, b_off + 24)
    recs, lsn = [], CHECKPOINT_LSN
    prune = {"kind": "PRUNE", "dead": DELETED}
    up1 = {"kind": "HOT_UPDATE", "old": FROM, "new": ROWS + 1, "tuple": tuple_bytes(a[0], a[1] - AMOUNT, XID, 0, 0x2800, ROWS + 1)}
    up2 = {"kind": "HOT_UPDATE", "old": TO, "new": ROWS + 2, "tuple": tuple_bytes(b[0], b[1] + AMOUNT, XID, 0, 0x2800, ROWS + 2)}
    for r, ln in ((prune, 24 + 2 * len(DELETED) + 8), (up1, 38 + TUPLE_LEN - 23), (up2, 38 + TUPLE_LEN - 23), ({"kind": "COMMIT"}, 34)):
        r["lsn"] = lsn
        recs.append(r)
        lsn += align(ln)
    return recs


def apply(p, r):
    if r["kind"] == "COMMIT":
        return
    if r["kind"] == "PRUNE":
        for o in r["dead"]:
            set_lp(p, o, 0, LP_DEAD, 0)
        live = []
        for o in range(1, (lower(p) - HEADER) // 4 + 1):
            off, fl, ln = get_lp(p, o)
            if fl == LP_NORMAL:
                live.append((off, o, ln))
        live.sort(reverse=True)
        src = bytes(p)
        up = struct.unpack_from("<H", p, 16)[0]
        for off, o, ln in live:
            up -= align(ln)
            p[up:up + ln] = src[off:off + ln]
            set_lp(p, o, up, LP_NORMAL, ln)
        struct.pack_into("<H", p, 14, up)
    else:
        off = get_lp(p, r["old"])[0]
        struct.pack_into("<I", p, off + 4, XID)
        struct.pack_into("<HHH", p, off + 12, 0, 0, r["new"])
        im2 = struct.unpack_from("<H", p, off + 18)[0]
        struct.pack_into("<H", p, off + 18, im2 | 0x4000)
        add_item(p, r["new"], r["tuple"])
    set_lsn(p, r["lsn"])


def content_mask(p):
    m = np.ones(BLCKSZ, dtype=bool)
    m[8:10] = False
    lo = min(lower(p), BLCKSZ)
    hi = min(max(upper(p), lo), BLCKSZ)
    m[lo:hi] = False
    return m


def diff_sectors(a, ref, m):
    d = (np.frombuffer(bytes(a), np.uint8) != np.frombuffer(bytes(ref), np.uint8)) & m
    return int(sum(1 << s for s in range(SECTORS) if d[s * SECTOR:(s + 1) * SECTOR].any()))


def main():
    old = old_page()
    recs = records()
    new = bytearray(old)
    for r in recs:
        apply(new, r)
    struct.pack_into("<H", new, 8, checksum(new))
    fpi = bytearray(old)
    apply(fpi, recs[0])
    fpi_bytes = BLCKSZ - (upper(fpi) - lower(fpi))
    fpi[lower(fpi):upper(fpi)] = bytes(upper(fpi) - lower(fpi))
    m_new = content_mask(new)
    changed = sum(1 << s for s in range(SECTORS) if old[s * SECTOR:(s + 1) * SECTOR] != new[s * SECTOR:(s + 1) * SECTOR])

    # With full-page writes the disk page is never read, so one recovery covers every tear.
    page = bytearray(fpi)
    for r in recs[1:]:
        if page_lsn(page) < r["lsn"]:
            apply(page, r)
    full_page_image_diff = diff_sectors(page, new, m_new)

    ow = np.frombuffer(bytes(old), dtype="<u4").copy()
    nw = np.frombuffer(bytes(new), dtype="<u4").copy()
    masks = np.arange(1 << SECTORS)
    sector_of_word = np.arange(2048) // 128
    pick = (masks[:, None] >> sector_of_word[None, :]) & 1
    words = np.where(pick == 1, nw[None, :], ow[None, :]).astype(np.uint32)
    stored = (words[:, 2] & 0xFFFF).astype(np.int64)
    words[:, 2] &= 0xFFFF0000
    computed = checksum_words(words)

    h = hashlib.sha256()
    fails, mixed, collisions, redo_bad = 0, 0, [], 0
    for mask in range(1 << SECTORS):
        t = bytearray(old)
        for s in range(SECTORS):
            if mask >> s & 1:
                t[s * SECTOR:(s + 1) * SECTOR] = new[s * SECTOR:(s + 1) * SECTOR]
        ok = int(stored[mask]) == int(computed[mask])
        is_mixed = (mask & changed) not in (0, changed)
        mixed += is_mixed
        fails += not ok
        if is_mixed and ok:
            collisions.append(mask)
        for r in recs:
            if page_lsn(t) < r["lsn"]:
                apply(t, r)
        d = diff_sectors(t, new, m_new)
        redo_bad += d != 0
        h.update(f"{mask} {int(computed[mask])} {d} {full_page_image_diff}\n".encode())

    out = {
        "source": "content/systems/databases/write-ahead-logging-experiments/torn_page_model.py",
        "oldChecksum": checksum(old),
        "newChecksum": checksum(new),
        "changed": changed,
        "fpiBytes": fpi_bytes,
        "fullPageImageDiff": full_page_image_diff,
        "checksumFailures": fails,
        "mixed": mixed,
        "collisions": collisions,
        "redoWrongWithoutChecksums": redo_bad,
        "digest": h.hexdigest(),
    }
    if len(sys.argv) == 4 and sys.argv[1] == "--pageinspect":
        host, port = sys.argv[2], sys.argv[3]
        samples = {}
        for mask in (0, 0xFFFF, 0x003F, 0xFFFE, 0x5A5A):
            t = bytearray(old)
            for s in range(SECTORS):
                if mask >> s & 1:
                    t[s * SECTOR:(s + 1) * SECTOR] = new[s * SECTOR:(s + 1) * SECTOR]
            sql = f"select page_checksum(decode('{bytes(t).hex()}','hex'), 0)"
            v = int(subprocess.run(["psql", "-h", host, "-p", port, "-U", "postgres", "-Atc", sql], capture_output=True, text=True, check=True).stdout)
            samples[str(mask)] = v & 0xFFFF
        out["pageinspect"] = samples
        out["pageinspectVersion"] = subprocess.run(["psql", "-h", host, "-p", port, "-U", "postgres", "-Atc", "show server_version"], capture_output=True, text=True, check=True).stdout.strip()
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
