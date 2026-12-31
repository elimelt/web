"""Cache and TLB sizes that processors report about themselves, from CPUID dumps.

The dumps are those of https://github.com/InstLatx64/InstLatx64 at commit
d302b02d08002d334c2ea2d3c1145f95eec5aee1.

    python3 cpuid.py <clone of InstLatx64> > cpuid.tsv

Intel lists caches in leaf 4 and TLBs in leaf 0x18, or before Ice Lake as code
bytes in leaf 2. AMD has them in 0x8000001d and 0x80000005/6. The first logical
processor of each dump is read, which on a hybrid chip is a P-core.
"""
import re
import sys
from pathlib import Path

DUMPS = """
00106A2_Nehalem-EP 00206A7_SandyBridge 00206D7_SandyBridgeE_00 00306C3_Haswell 00306F2_HaswellEP
00306D4_Broadwell 00406F1_BroadwellE_02 00506E3_SkyLake_01 0050654_SkylakeXeon 0050657_CascadeLakeXeon
00706E5_IceLakeY 00606A6_ICX_CPUID2 00906A3_AlderLakeP_00 0090672_AlderLake_01_LC_BC
0090672_AlderLake_01_BC_AVX512 00806F8_SapphireRapids_06 00B0671_RaptorLake_01 00B06A2_RaptorLakeP_04
00C06F2_EmeraldRapids_03 00A06A4_MeteorLake_10 00A06D1_GraniteRapids_03 00B06D1_LunarLake_04
00C0662_ArrowLake_08
0800F12_K17_Zen 0800F11_K17_Zen_CPUID4 0800F82_K17_ZenP 0830F10_K17_Rome 0870F10_K17_Matisse_CPUID4
0A00F11_K19_Milan_02 0A20F10_K19_Vermeer2 0A10F11_K19_Genoa_01 0A60F12_K19_Raphael_04
0B00F21_K20_Turin_01 0B40F40_K20_GraniteRidge_02
""".split()

# Intel's descriptor bytes of leaf 2, those for 4 KiB pages: first-level data TLB, second level.
FIRST = {0x03: 64}
SECOND = {0xCA: 512, 0xC1: 1024, 0xC3: 1536}


def leaves(text):
    found = {}
    for m in re.finditer(r"CPUID ([0-9A-F]{8}): ([0-9A-F]{8})-([0-9A-F]{8})-([0-9A-F]{8})-([0-9A-F]{8})", text):
        leaf = int(m[1], 16)
        if leaf == 0 and 0 in found:  # the second logical processor starts here
            break
        found.setdefault(leaf, []).append([int(m[i], 16) for i in range(2, 6)])
    return found


def caches(found):
    size = {}
    for a, b, c, _ in found.get(4, []) + found.get(0x8000001D, []):
        if a & 31 in (1, 3):  # data or unified
            size[a >> 5 & 7] = ((b >> 22) + 1) * ((b >> 12 & 1023) + 1) * ((b & 4095) + 1) * (c + 1) // 1024
    return size.get(1), size.get(2)


def tlbs(found):
    """Entries for 4 KiB pages: first level (loads), second level."""
    if 0x80000005 in found and found[0x80000005][0][1]:
        return found[0x80000005][0][1] >> 16 & 255, found[0x80000006][0][1] >> 16 & 4095
    first = second = 0
    for _, b, c, d in found.get(0x18, []):
        if b & 1 and d & 31 in (1, 3, 4):  # holds 4 KiB pages; data, unified or load-only
            if d >> 5 & 7 == 1:
                first += (b >> 16) * c
            else:
                second += (b >> 16) * c
    if first:
        return first, second
    for i, register in enumerate(found[2][0]):
        for shift in range(0, 32, 8):
            if register >> 31 or (i, shift) == (0, 0):
                continue
            first += FIRST.get(register >> shift & 255, 0)
            second += SECOND.get(register >> shift & 255, 0)
    return first, second


def row(path):
    found = leaves(path.read_text(errors="replace"))
    a = found[1][0][0]
    family = (a >> 8 & 15) + (a >> 20 & 255 if a >> 8 & 15 == 15 else 0)
    model = (a >> 4 & 15) + (a >> 12 & 0xF0)
    name = b"".join(r.to_bytes(4, "little") for k in (2, 3, 4) for r in found[0x80000000 + k][0])
    name = " ".join(name.replace(b"\0", b"").decode("latin1").split())
    seven = found.get(7, [[0] * 4])[0]
    flags = [n for n, on in (("avx512f", seven[1] >> 16 & 1), ("avx512_vnni", seven[2] >> 11 & 1)) if on]
    return [path.name.removesuffix(".txt"), name, family, model, f"{model:#04x}", a & 15,
            *caches(found), *tlbs(found), " ".join(flags) or "-"]


if __name__ == "__main__":
    clone = Path(sys.argv[1])
    print("dump\tname\tfamily\tmodel\thex\tstepping\tL1d KiB\tL2 KiB\tL1 dTLB\tL2 TLB\tAVX-512")
    for want in DUMPS:
        paths = [p for vendor in ("GenuineIntel", "AuthenticAMD")
                 for p in (clone / vendor / f"{vendor}{want}_CPUID.txt", clone / vendor / f"{vendor}{want}.txt")
                 if p.exists()]
        if len(paths) != 1:
            sys.exit(f"{want}: {len(paths)} dumps")
        print(*row(paths[0]), sep="\t")
