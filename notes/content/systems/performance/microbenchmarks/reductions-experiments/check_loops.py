#!/usr/bin/env python3
"""Compiles the loops of the reductions note and checks what the page says of them.

Needs gcc 13.3, clang 18.1 and objdump. Times nothing.
Usage: python3 check_loops.py
"""
import ctypes
import re
import subprocess
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
BENCH = HERE.parent
MARCH = "-march=emeraldrapids"


def compiled(cc, source, function, *flags):
    with tempfile.TemporaryDirectory() as d:
        subprocess.run([cc, "-O3", MARCH, *flags, "-c", str(source), "-o", f"{d}/a.o"], check=True)
        out = subprocess.run(["objdump", "-d", "--no-show-raw-insn", f"--disassemble={function}", f"{d}/a.o"],
                             check=True, capture_output=True, text=True).stdout
    return [(int(m[1], 16), " ".join(m[2].split())) for m in re.finditer(r"^\s+([0-9a-f]+):\s+(.*)$", out, re.M)]


def main_loop(code):
    """The longest loop without a jump inside that adds from memory."""
    best = []
    for i, (at, ins) in enumerate(code):
        m = re.match(r"(j\w+) ([0-9a-f]+) <", ins)
        if m and int(m[2], 16) < at:
            body = [t for a, t in code if int(m[2], 16) <= a < at]
            inside = any(re.match(r"j|ret", t) for t in body)
            if not inside and any(re.match(r"v?p?add\w* .*\(%", t) for t in body) and len(body) > len(best):
                best = body + [m[1]]
    return best


def printed(name):
    lines = [" ".join(l.replace("loop:", "").split()) for l in (HERE / name).read_text().splitlines()]
    return lines[:-1] + [lines[-1].split()[0]]


def adds(code, name):
    return [t for t in main_loop(code) if t.startswith(name)]


kernels = BENCH / "reductions_kernels.c"
clang_src = BENCH / "reductions_clang.c"

gcc = main_loop(compiled("gcc", kernels, "red_naive"))
assert gcc == printed("gcc_loop.s"), gcc
by_hand = main_loop(compiled("gcc", kernels, "red_simd"))
assert by_hand == [t.replace("%rdx,%rax", "%rax,%rcx") for t in gcc], by_hand  # the same but for the end's register
assert main_loop(compiled("clang", clang_src, "red_opt")) == printed("clang_loop.s")

wide = "-mprefer-vector-width=512"
assert "%zmm" in str(main_loop(compiled("gcc", kernels, "red_naive", wide)))
assert "%zmm" in str(main_loop(compiled("clang", clang_src, "red_opt", wide)))

# the fold's C: four adds a turn like the measured loop, and the right sums
four = HERE / "four_sums.c"
in_loop = adds(compiled("gcc", four, "four_sums"), "vpaddq")
assert len(in_loop) == 4 == len(adds(compiled("gcc", kernels, "red_ilp_simd"), "vpaddq")), in_loop
with tempfile.TemporaryDirectory() as d:
    subprocess.run(["gcc", "-O2", "-mavx2", "-shared", "-fPIC", str(four), "-o", f"{d}/four.so"], check=True)
    call = ctypes.CDLL(f"{d}/four.so").four_sums
    call.restype = ctypes.c_uint64
    for n in range(70):
        a = [pow(7, i + 40, 2**64) for i in range(n)]
        assert call((ctypes.c_uint64 * n)(*a), ctypes.c_size_t(n)) == sum(a) % 2**64, n

double = HERE / "double_sum.c"
for cc, sums in (("gcc", 1), ("clang", 4)):
    plain = compiled(cc, double, "sum", "-fopenmp-simd")
    # one chain: every add in the loop is scalar and goes into xmm0
    assert adds(plain, "vaddsd") and all(t.endswith("%xmm0,%xmm0") for t in adds(plain, "vaddsd"))
    assert not [t for _, t in plain if t.startswith("vaddpd")]
    allowed = adds(compiled(cc, double, "sum_any_order", "-fopenmp-simd"), "vaddpd")
    assert len(allowed) == sums and all("%ymm" in t for t in allowed), allowed
    ignored = compiled(cc, double, "sum_any_order")
    assert not [t for _, t in ignored if t.startswith("vaddpd")], "without the flag the pragma does nothing"

assert (0.1 + 0.2) + 0.3 != 0.1 + (0.2 + 0.3)
print("ok: the printed loops, the 512-bit flag and the double sum are what these compilers make")
