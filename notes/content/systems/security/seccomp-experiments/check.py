"""Runs filters on the kernel and keeps what it did, for the tests of the page's interpreter.

usage: python3 check.py CALLS BPF_ASM > verdicts.json
CALLS is calls.c compiled, BPF_ASM the kernel's tools/bpf/bpf_asm (Linux 6.18).
Reads filters.json: the page's filters with every name replaced by its number."""
import json, random, subprocess, sys, os

calls, bpf_asm = sys.argv[1:]
here = os.path.dirname(os.path.abspath(__file__))


def assemble(text):
    out = subprocess.run([bpf_asm, "/dev/stdin"], input=text, capture_output=True, text=True, check=True).stdout
    rows = [tuple(map(int, r.split())) for r in out.strip().rstrip(",").split(",")[1:]]
    return "".join("%04x%02x%02x%08x" % r for r in rows)


def random_filter(r):
    """Loads, sums and forward jumps over values that occur in the calls. The kernel
    rejects some of these, for a shift by more than 31."""
    n = r.randint(3, 24)
    text = []
    for i in range(n):
        kind = r.random()
        ahead = lambda: "l%d" % r.randint(i + 1, n)
        k = r.choice([0, 1, 2, 3, 5, 38, 41, 231, 257, 0x40000101, 0xC000003E, 0x40000003, 0xFFFFFF9C, r.getrandbits(32)])
        if i == 0 or kind < 0.3:
            body = "ld [%d]" % (4 * r.choice([0, 0, 0, 1, 1, 4, 5, 6, r.randrange(16)]))
        elif kind < 0.4:
            body = "%s #%d" % (r.choice(["and", "or", "rsh", "lsh", "add", "sub"]), k if kind < 0.35 else r.randint(0, 31))
        elif kind < 0.45:
            body = "ret #%d" % r.choice([0x7FFF0000, 0x50001])
        elif kind < 0.7:
            body = "%s #%d, %s" % (r.choice(["jeq", "jne", "jgt", "jge", "jlt", "jle", "jset"]), k, ahead())
        else:
            body = "%s #%d, %s, %s" % (r.choice(["jeq", "jgt", "jge", "jset"]), k, ahead(), ahead())
        text.append("l%d: %s" % (i, body))
    text.append("l%d: ret #%d" % (n, r.choice([0x7FFF0000, 0x50001, 0x80000000])))
    return "\n".join(text) + "\n"


r = random.Random(4)
filters = json.load(open(os.path.join(here, "filters.json")))
filters.update({"random %d" % i: random_filter(r) for i in range(80)})
code = {name: assemble(text) for name, text in filters.items()}
out = subprocess.run([calls, "run", *code.values()], capture_output=True, text=True, check=True).stdout.splitlines()
rows = [{"name": n, "source": filters[n], "hex": h, "kernel": list(json.loads(o).values())} for (n, h), o in zip(code.items(), out)]
print("[\n" + ",\n".join(json.dumps(x) for x in rows) + "\n]")
