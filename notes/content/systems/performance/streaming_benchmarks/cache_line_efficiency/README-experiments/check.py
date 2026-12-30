"""Checks what the page says about benchmark.c. Nothing here is timed.

    python3 check.py > check.txt        needs gcc, clang and llvm-objdump
"""
import json
import re
import subprocess
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
NOTE = HERE.parent
SOURCE = NOTE / "benchmark.c"
FLAGS = ["-O3", "-Wall", "-std=c11", "-march=armv8.5-a+simd"]

# There is no macOS SDK here, so these declare the few things benchmark.c uses.
HEADERS = {
    "stdio.h": "int puts(const char *); int printf(const char *, ...);",
    "stdlib.h": "#include <stddef.h>\nvoid *malloc(size_t); void free(void *);"
    " int rand(void); int posix_memalign(void **, size_t, size_t);",
    "stdint.h": "typedef __UINT8_TYPE__ uint8_t; typedef __UINT64_TYPE__ uint64_t;",
    "string.h": "#include <stddef.h>\nvoid *memcpy(void *, const void *, size_t);"
    " void *memset(void *, int, size_t);",
    "time.h": "struct timespec { long tv_sec, tv_nsec; };\n#define CLOCK_MONOTONIC 6\n"
    "int clock_gettime(int, struct timespec *);",
}


def run(*cmd):
    return subprocess.run([str(c) for c in cmd], check=True, text=True, capture_output=True).stdout


def loop_of(listing):
    """The instructions of the only backward branch that adds 0x40 to its index."""
    rows = re.findall(r"^\s*([0-9a-f]+):\s+(\S+)\s*([^;\n]*)", listing, re.M)
    at = {int(a, 16): i for i, (a, _, _) in enumerate(rows)}
    found = []
    for i, (_, op, args) in enumerate(rows):
        m = re.match(r"0x([0-9a-f]+)", args) if op == "b.lo" else None
        if m and at[int(m[1], 16)] < i:
            body = rows[at[int(m[1], 16)]: i + 1]
            if any("#0x40" in a for _, _, a in body):
                found.append([(o, re.sub(r"#0x([0-9a-f]+)", lambda h: f"#{int(h[1], 16)}", a.strip())) for _, o, a in body])
    assert len(found) == 1, found
    return found[0]


def printed():
    text = (HERE / "loops-arm64.s").read_text()
    out = {}
    for block in text.strip().split("\n\n"):
        name, *lines = block.splitlines()
        out[name.rstrip(":")] = [tuple(l.split(None, 1)) for l in lines]
    return out


def lines_with(path, start, end):
    text = path.read_text()
    a = text.index(start)
    return re.sub(r"\s+", " ", text[a: text.index(end, a)])


with tempfile.TemporaryDirectory() as t:
    tmp = Path(t)
    for name, body in HEADERS.items():
        (tmp / name).write_text(body + "\n")
    run("clang", *FLAGS, "--target=arm64-apple-macos14", "-isystem", tmp, "-c", SOURCE, "-o", tmp / "arm.o")
    dump = run("llvm-objdump", "-d", "--no-show-raw-insn", tmp / "arm.o")
    starts = [dump.index("ltmp0>:"), dump.index("<_seq_full>:"), dump.index("<_rand_chase>:")]
    for name, a, b in [("seq8", *starts[:2]), ("seq64", *starts[1:])]:
        built, shown = loop_of(dump[a:b]), printed()[name]
        assert built[:-1] == shown[:-1] and shown[-1] == ("b.lo", name), (built, shown)
        print(f"{name}: the printed loop is clang's for arm64 macOS, {len(shown)} instructions")

    # The repaired loop of flip.c: two ldp of two 16-byte registers, at four different offsets.
    run("clang", *FLAGS, "--target=arm64-apple-macos14", "-isystem", tmp, "-c", HERE / "flip.c", "-o", tmp / "flip.o")
    dump = run("llvm-objdump", "-d", "--no-show-raw-insn", tmp / "flip.o")
    body = loop_of(dump[dump.index("<_repaired>:"): dump.index("<_matters>:")])
    wide = [args for op, args in body if op == "ldp"]
    assert sorted(re.sub(r"q\d+, q\d+, ", "", w) for w in wide) == ["[x9, #32]", "[x9]"], wide
    print("repaired: four 16-byte loads of the buffer per 64 bytes, clang for arm64 macOS")

    # x86-64: one 1-byte load of the buffer per 64 bytes, from -O1 up.
    for cc, levels in [("gcc", "123"), ("clang", "123")]:
        for level in levels:
            asm = run(cc, f"-O{level}", "-w", "-std=c11", "-S", SOURCE, "-o", "-")
            asm = re.sub(r"[ \t]*#.*", "", asm)
            body = asm[asm.index("\nseq_full:"): asm.index("\nrand_chase:")]
            loops = [m for m in re.findall(r"\n(\.L\w+):([^:]*?)\n\tj\w+\t\1\n", body)]
            loops = [text for _, text in loops if "$64" in text]
            assert len(loops) == 1 and loops[0].count("movzbl") == 1, (cc, level, loops)
            assert not re.search(r"memcpy|xmm|ymm", loops[0])
            print(f"seq64, x86-64, {cc} -O{level}: one 1-byte load of the buffer per 64 bytes")

    # flip.c holds the same loops, and gives the same answer however it is built.
    for a, b in [("s += *(uint64_t", ";"), ("__attribute__((aligned", "}")]:
        assert lines_with(SOURCE, a, b) == lines_with(HERE / "flip.c", a, b)
    results = set()
    for cc in ("gcc", "clang"):
        for level in "0123":
            run(cc, f"-O{level}", "-std=c11", "-Wall", "-Werror", HERE / "flip.c", "-o", tmp / "flip")
            results.add(run(tmp / "flip"))
    assert results == {(HERE / "flip.txt").read_text()}
    print("flip.txt: the same from gcc and clang at -O0 to -O3")

    # lines.c checks every sum before it times anything.
    for cc in ("gcc", "clang"):
        run(cc, "-O3", "-std=c11", "-Wall", "-Werror", HERE / "lines.c", "-o", tmp / "lines")
        run(tmp / "lines", 8, 1)
    print("lines.c: builds and passes its own checks (8 MiB, times ignored)")

page = (NOTE / "README.mdx").read_text()


def row(*cells):
    want = "| " + " | ".join(cells) + " |"
    assert want in page, want
    print("in the page:", want)


# Every listing starts and ends where the page says it does.
for file, first, last in [
    ("benchmark.c", "for (size_t i = 0; i < n", "s += *(uint64_t *)(buf + i);"),
    ("benchmark.c", "for (size_t i = 0; i < n", "}"),
    ("benchmark.c", "for (size_t i = 0; i < lines", "}"),
    ("README-experiments/flip.c", "int matters(", "}"),
    ("README-experiments/flip.c", "uint64_t word[8]", "s += sum;"),
]:
    text = (NOTE / file).read_text().splitlines()
    spans = [tuple(map(int, m)) for m in re.findall(rf'file="{re.escape(file)}" lines="(\d+)-(\d+)"', page)]
    assert any(text[a - 1].strip().startswith(first) and text[b - 1].strip() == last for a, b in spans), (file, first)
print("listings: each starts and ends on the lines meant")

print("VM runs, ns per step")
rows = [l.split(",") for l in (HERE / "vm-results.txt").read_text().split() if l[0].isdigit()]
for i, (a, b, _) in enumerate(rows, 1):
    row(str(i), a, b, f"{8 / float(a):.1f}", f"{64 / float(b):.1f}")
    print(f"  seq64 / seq8 = {float(b) / float(a):.2f}; a step of seq64 is {1 - 8 * float(a) / float(b):.1%} shorter")

ns = 64 / 11.94
print(f"one time, {ns:.2f} ns: 64 B {64 / ns:.2f}, 1 B {1 / ns:.3f} GB/s")
print(f"laptop: {64 / 55:.3f} ns, {8 / .07:.0f} ns ({8 / .075:.0f} to {8 / .065:.0f}); GB/s {55 / .07:.0f} times, steps {8 / .07 / (64 / 55):.0f} times")

g = json.loads((NOTE.parents[1] / "microbenchmarks/reductions_bench-summary.json").read_text())["lines_gbs"]
one, eight, wide = (g[k]["median"] for k in ("scalar_1_per_line", "scalar_8_per_line", "zmm_1_per_line"))
for words, v, used in [("one of 8 bytes", one, one / 8), ("eight of 8 bytes", eight, eight), ("one of 64 bytes", wide, wide)]:
    row(words, f"{64 / v:.1f} ns", f"{v:.1f}", f"{used:.1f}")
ranges = [f"{g[k]['min']:.1f} to {g[k]['max']:.1f}" for k in ("scalar_1_per_line", "scalar_8_per_line", "zmm_1_per_line")]
assert f"ranged from {ranges[0]}, {ranges[1]} and {ranges[2]} GB/s" in page, ranges
print("in the page: ranges", ranges)
print(f"useful bytes: eight loads {eight / (one / 8):.2f} times one load, a wide load {wide / (one / 8):.2f} times")
