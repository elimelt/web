"""Counts the adds and subtracts that the loops of choose.c execute.

    python3 count_ops.py > results/x86.json

Needs gcc, objdump and a processor with AVX-512. It steps through each loop,
looks every address up in the disassembly and counts the arithmetic between a
and b: vpaddd and vpsubd, and in the scalar remainder lea and sub, both of which
GCC runs for every element, because it ends in a conditional move.
"""
import collections, json, pathlib, random, re, subprocess, tempfile

here = pathlib.Path(__file__).parent
CASES = [(n, "") for n in (1, 7, 8, 15, 16, 17, 31, 32, 33, 40, 43, 64)]
CASES += [(40, "12"), (40, "0,39"), (43, "42"), (40, ",".join(map(str, range(1, 40, 2)))),
          (64, ",".join(map(str, range(32, 64)))), (40, ",".join(map(str, range(40))))]
random.seed(1)
for _ in range(40):
    n = random.randint(1, 64)
    p = random.choice([0.02, 0.1, 0.5, 0.95])
    CASES.append((n, ",".join(str(i) for i in range(n) if random.random() < p)))

with tempfile.TemporaryDirectory() as tmp:
    exe = f"{tmp}/step"
    subprocess.run(["gcc", "-O2", "-fno-tree-vectorize", "-fno-inline", "-march=x86-64-v4",
                    "-static", "-o", exe, here / "step.c", here / "choose.c", here / "loops.c"], check=True)
    names, current = {}, ""
    for line in subprocess.run(["objdump", "-d", "--no-show-raw-insn", exe], check=True,
                               capture_output=True, text=True).stdout.splitlines():
        if m := re.match(r"[0-9a-f]+ <(\w+)>:", line):
            current = m[1]
        elif current.startswith("choose") and (m := re.match(r"\s*([0-9a-f]+):\s+(\S+)\s*(.*)", line)):
            names[m[1]] = (current, m[2], m[3])
    out = []
    for loop in ("avx2", "avx2_test", "avx512", "avx512_test"):
        for n, minus in CASES:
            run = subprocess.run([exe, loop, str(n), minus], capture_output=True, text=True)
            assert run.returncode == 0, (loop, n, minus, run)
            ops = collections.Counter()
            for addr in run.stdout.split():
                fn, op, args = names.get(addr, ("", "", ""))
                if op in ("vpaddd", "vpsubd"):
                    ops["+" if op == "vpaddd" else "-"] += 1
                elif fn == "choose" and re.fullmatch(r"\(%\w+,%\w+(,1)?\),%\w+", args) and op == "lea":
                    ops["+"] += 1
                elif fn == "choose" and re.fullmatch(r"%\w+,%\w+", args) and op.startswith("sub"):
                    ops["-"] += 1
            out.append(dict(loop=loop, n=n, minus=[int(i) for i in minus.split(",") if i],
                            plus_ops=ops["+"], minus_ops=ops["-"]))
print("[\n" + ",\n".join(json.dumps(r) for r in out) + "\n]")
