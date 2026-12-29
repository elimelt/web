"""make_data.py OLD NEW NOBMI2: turns the output of rawjit on 6.18, on 7.4, and on 7.4
without BMI2 into the data of the page's figures and of their tests."""
import json, re, subprocess, sys, tempfile
from pathlib import Path

def read(file):
    runs = {}
    for line in Path(file).read_text(errors="replace").splitlines():
        if m := re.search(r"((?:grid|loop|chain|random|dns|rewrites)\b.*?)(?: ([0-9a-f]{16,}))? ([0-9a-f]{16,})$", line):
            runs[m[1]] = m[2], bytes.fromhex(m[3])
    return runs

old, new, plain = map(read, sys.argv[1:4])
END = bytes.fromhex("31c0 415f 415e 415d 5b c9 c3")          # r0 = 0; exit

def cell(runs, op, d, s):
    """The bytes that one instruction adds to a program that is otherwise the same."""
    base = runs["grid baseload" if op == "load" else "grid base"][1]
    image = runs[f"grid {op} {d} {s}"][1]
    start = len(base) - len(END)
    assert base.endswith(END) and image.endswith(END) and image[:start] == base[:start]
    return image[start:len(image) - len(END)].hex()

def grid(runs, op):
    return [[cell(runs, op, d, s) for s in range(10)] for d in range(10)]

ops = {op: grid(new, op) for op in ["+=", "w+=", "*=", "/=", "%=", "<<=", "load"]}
ops["<<= without BMI2"] = grid(plain, "<<=")
before = {op: grid(old, op) for op in ["/=", "%=", "<<=", "load"]}
size = lambda g: [[len(c) // 2 for c in row] for row in g]
images = {k: [x, j.hex()] for k, (x, j) in new.items() if not k.startswith("grid") and k != "rewrites"}
figures = Path(sys.argv[4])
(figures / "registers" / "data.json").write_text(json.dumps(ops, separators=(",", ":")))
(figures / "compiler" / "images.json").write_text(json.dumps(images, separators=(",", ":")).replace('],"', '],\n"'))
Path(__file__).with_name("results.json").write_text(json.dumps({
    "sizes on 6.18": {op: size(g) for op, g in before.items()},
    "loop jumps on 6.18": {k[5:]: j.hex()[:-8][-12:] for k, (_, j) in old.items() if k.startswith("loop")},
    "loop jumps on 7.4": {k[5:]: j.hex()[:-8][-12:] for k, (_, j) in new.items() if k.startswith("loop")},
    "rewrites on 7.4": [new["rewrites"][0], new["rewrites"][1].hex()],
    "dns on 6.18": old["dns"][1].hex(), "dns on 7.4": new["dns"][1].hex(),
}, indent=0))

# objdump's reading of every instruction in them, to check the page's own against
def objdump(code):
    with tempfile.NamedTemporaryFile() as f:
        f.write(code), f.flush()
        text = subprocess.run(["objdump", "-D", "-b", "binary", "-mi386:x86-64", "-Mintel", "--insn-width=15", f.name],
                              capture_output=True, text=True, check=True).stdout
    for line in text.splitlines():
        if m := re.match(r" +[0-9a-f]+:\t([0-9a-f ]+)\t(.*)", line):
            yield m[1].replace(" ", ""), re.sub(r" +", " ", m[2]).strip()

known = {}
for code in {c for g in ops.values() for row in g for c in row}:
    known.update(objdump(bytes.fromhex(code)))
for _, image in images.values():
    known.update(list(objdump(bytes.fromhex(image)))[6:])     # past the prologue
(figures / "objdump.json").write_text(json.dumps(dict(sorted(known.items())), separators=(",", ":")).replace('","', '",\n"'))
print(len(images), "images,", len(known), "instructions")
