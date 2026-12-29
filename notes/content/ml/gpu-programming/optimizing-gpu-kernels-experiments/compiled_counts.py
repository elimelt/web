"""Compiles kernels.cu for the H100 and counts the machine instructions a warp
issues, by walking the disassembly. Nothing runs: there was no GPU.

A predicated instruction (@P1 LDS ...) counts even when no lane of the warp has
the predicate set, because it is issued all the same. Loop bodies are counted
once per trip; branches that skip out-of-range elements are not taken; a
predicated EXIT ends every warp but the block's first.

Needs nvcc and cuobjdump (pip install nvidia-cuda-nvcc nvidia-cuda-cuobjdump):

  NVCC=.../nvcc python3 compiled_counts.py    writes results/compiled_counts.json
                                              and results/kernels.sass.txt
"""
import json
import os
import re
import subprocess
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
NVCC = os.environ.get("NVCC", "nvcc")
# Arithmetic on integers, a warp's lanes together (the U... ones run beside it).
INTEGER = {"IMAD", "ISETP", "IADD3", "VIADD", "LEA", "SHF", "LOP3", "PRMT", "MOV"}
OBJDUMP = str(Path(NVCC).with_name("cuobjdump")) if "/" in NVCC else "cuobjdump"


def disassemble(*flags):
    """{function: [(address, instruction), ...]}"""
    with tempfile.TemporaryDirectory() as tmp:
        cubin = f"{tmp}/k.cubin"
        subprocess.run([NVCC, "-arch=sm_90", "-cubin", *flags, "-o", cubin, HERE / "kernels.cu"], check=True)
        text = subprocess.run([OBJDUMP, "-sass", cubin], check=True, capture_output=True, text=True).stdout
    out, name = {}, None
    for line in text.splitlines():
        if m := re.search(r"Function : (\S+)", line):
            out[name := m[1]] = []
        elif m := re.match(r"\s+/\*([0-9a-f]{4})\*/\s+(.*?)\s*;", line):
            if m[2] != "NOP":
                out[name].append((int(m[1], 16), m[2]))
    return out


def walk(code, trips=1):
    """Instructions issued by a warp, as (warps without thread 0, the block's
    first warp), by one pass of the loop body (0 if there is no loop), and the
    first warp's integer instructions."""
    index = {address: i for i, (address, _) in enumerate(code)}
    i = n = body = integer = 0
    left = {}
    others = None
    while True:
        address, text = code[i]
        n += 1
        op = re.sub(r"^@!?P\d ", "", text)
        integer += re.split(r"[. ]", op)[0] in INTEGER
        if op == "EXIT":
            if text == op:
                return others or n, n, body, integer
            others = n
        if m := re.match(r"BRA 0x([0-9a-f]+)", op):
            target = int(m[1], 16)
            if target < address:  # the loop's closing branch
                body = i - index[target] + 1
                left.setdefault(address, trips)
                left[address] -= 1
                if left[address]:
                    i = index[target]
                    continue
        i += 1


def main():
    listing, counts = [], {}

    def add(name, code, trips=1, guard=False):
        """guard: the predicated EXIT is for threads out of range, so no warp takes it."""
        others, first, body, integer = walk(code, trips)
        others = first if guard else others
        counts[name] = {"static": len(code) - 1, "loop_body": body, "warp": others, "first_warp": first, "integer": integer}
        listing.append(f"== {name}")
        listing.extend(f"{a:04x}  {t}" for a, t in code)

    plain = disassemble()
    for k in (1, 2, 3):
        add(f"reduce{k}", plain[f"reduce{k}"], trips=7)
        add(f"reduce{k}_fixed", plain[f"reduce{k}_fixed"])
    add("reduce1_sum32", plain["reduce1_sum32"], trips=7)
    for k in ("residual", "rmsnorm", "residual_rmsnorm"):
        add(k, plain[k])
    # Blocks of (TILE, 8) threads: 8 rows at a time, so TILE / 8 trips.
    add("transpose_rows", plain["transpose_rows"], guard=True)
    add("transpose_tiled", plain["transpose_tiled"], trips=4)
    add("transpose_tiled_padded", disassemble("-DPAD=1")["transpose_tiled"], trips=4)
    add("transpose_tiled_64", disassemble("-DTILE=64")["transpose_tiled"], trips=8)

    (HERE / "results/compiled_counts.json").write_text(json.dumps(counts, indent=1) + "\n")
    (HERE / "results/kernels.sass.txt").write_text("\n".join(listing) + "\n")
    print(f"{'kernel':24s}{'static':>8s}{'loop':>6s}{'warp':>6s}{'first':>7s}{'integer':>9s}")
    for name, c in counts.items():
        print(f"{name:24s}{c['static']:8d}{c['loop_body']:6d}{c['warp']:6d}{c['first_warp']:7d}{c['integer']:9d}")


if __name__ == "__main__":
    main()
