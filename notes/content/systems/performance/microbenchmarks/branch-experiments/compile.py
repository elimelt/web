#!/usr/bin/env python3
"""What the compilers make of loops.c. Writes compiled.json.

For each compiler, element type and level: whether the path through each loop
depends on the data (paths.c steps through it), and for two builds the
machine code of sum_if's loop.   python3 compile.py [--check]
"""
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).parent
QUIET = ["-masm=intel", "-fno-asynchronous-unwind-tables", "-fcf-protection=none"]


def sh(*args):
    return subprocess.run([str(a) for a in args], check=True, capture_output=True, text=True).stdout


def assembly(cc, elem, *flags):
    return sh(cc, *flags, f"-DELEM={elem}", *QUIET, "-S", HERE / "loops.c", "-o", "-")


def loop(asm, name):
    """The instructions and labels of the innermost loop of one function."""
    body = asm.split(f"\n{name}:\n", 1)[1].split("\t.size", 1)[0]
    lines = [l.strip().replace("\t", " ") for l in body.splitlines()]
    lines = [l for l in lines if l.endswith(":") or not l.startswith((".", "#"))]
    for end, line in enumerate(lines):
        jump = re.match(r"j\w+ (\.L\w+)$", line)
        if jump and f"{jump[1]}:" in lines[:end]:
            return lines[lines.index(f"{jump[1]}:") : end + 1]
    raise SystemExit(f"no loop in {name}")


def branches(cc, elem, *flags):
    with tempfile.TemporaryDirectory() as tmp:
        sh(cc, *flags, f"-DELEM={elem}", "-c", HERE / "loops.c", "-o", f"{tmp}/l.o")
        sh(cc, f"-DELEM={elem}", HERE / "paths.c", f"{tmp}/l.o", "-o", f"{tmp}/p")
        return {k: v["branch"] for k, v in json.loads(sh(f"{tmp}/p")).items()}


result = {
    "compilers": {cc: sh(cc, "--version").splitlines()[0] for cc in ("gcc", "clang")},
    "sum_if gcc -O2": {t: loop(assembly("gcc", t, "-O2"), "sum_if") for t in ("uint64_t", "double")},
    # Four elements a step: the mask loop with AVX2.
    "sum_mask gcc -O3 -march=x86-64-v3": loop(assembly("gcc", "uint64_t", "-O3", "-march=x86-64-v3"), "sum_mask"),
    "branch on the data": {
        f"{cc} {level} {t}": branches(cc, t, level)
        for cc in ("gcc", "clang")
        for level in ("-O0", "-O1", "-O2", "-O3")
        for t in ("uint64_t", "double")
    }
    | {"gcc -O3 -fno-trapping-math double": branches("gcc", "double", "-O3", "-fno-trapping-math")},
}
text = json.dumps(result, indent=1) + "\n"
out = HERE / "compiled.json"
if "--check" in sys.argv:
    print("same" if out.read_text() == text else "different")
else:
    out.write_text(text)
