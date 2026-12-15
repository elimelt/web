"""Join a program's source lines, translated BPF instructions and x86-64 JIT output
(through the kernel's line info) into the JSON the JIT explorer figure replays."""
import json, subprocess, sys, tempfile, os, re
def objdump(hexbytes):
    with tempfile.NamedTemporaryFile(suffix=".bin", delete=False) as f:
        f.write(bytes.fromhex(hexbytes)); fn = f.name
    out = subprocess.run(["objdump", "-D", "-b", "binary", "-m", "i386:x86-64", "-M", "intel", fn], capture_output=True, text=True).stdout
    os.unlink(fn)
    ins = []
    for line in out.splitlines():
        m = re.match(r"\s+([0-9a-f]+):\t((?:[0-9a-f]{2} )+)\s*\t?(.*)", line)
        if not m:
            continue
        asm = re.sub(r"\s+", " ", m[3].strip())
        if not asm and ins:  # objdump wraps the bytes of a long instruction onto a second line
            ins[-1][1] += " " + m[2].strip()
        else:
            ins.append([int(m[1], 16), m[2].strip(), asm])
    return ins
def build(name, srcfile):
    d = json.load(open(f"{name}.json")); xl = json.load(open(f"{name}.xlated.json"))
    src = open(srcfile).read().split("\n")
    base = d["ksyms"][0]
    x86 = objdump(d["jited"])
    xtext = [i["disasm"] for i in xl]
    # line info counts 8-byte instruction slots; ld_imm64 (opcode 0x18) occupies two
    raw = bytes.fromhex(d["xlated"]); slot2idx = {}; idx = 0; s = 0
    while s < len(raw) // 8:
        slot2idx[s] = idx; s += 2 if raw[s * 8] == 0x18 else 1; idx += 1
    slot2idx[s] = idx
    li = d["line_info"]; jli = [a - base for a in d["jited_line_info"]]
    groups = []
    if jli and jli[0] > 0:
        groups.append({"line": None, "bpf": [], "x86": [i for i in x86 if i[0] < jli[0]]})
    for k, (slot, line, col) in enumerate(li):
        insn_off = slot2idx[slot]
        nxt_insn = slot2idx[li[k + 1][0]] if k + 1 < len(li) else len(xtext)
        lo = jli[k]; hi = jli[k + 1] if k + 1 < len(jli) else 1 << 30
        groups.append({"line": line, "col": col, "bpf": [[j, xtext[j]] for j in range(insn_off, nxt_insn)],
                       "x86": [i for i in x86 if lo <= i[0] < hi]})
    # Mask kernel addresses (map pointers) and name call targets after the BPF call they implement.
    for g in groups:
        calls = [t for _, t in g["bpf"] if "call " in t]
        for ins in g["x86"]:
            if ins[2].startswith("movabs") and re.search(r"0xffff[0-9a-f]{12}", ins[2]):
                ins[2] = re.sub(r"0xffff[0-9a-f]{12}", "<map address>", ins[2])
                b = ins[1].split(); ins[1] = " ".join(b[:2] + ["··"] * (len(b) - 2))
            if ins[2].startswith("call "):
                callee = re.sub(r"call ([\w]+)#\d+", r"\1", calls.pop(0)).split(") ")[-1] if calls else "?"
                ins[2] = "call " + callee.replace("call ", "")
                b = ins[1].split(); ins[1] = " ".join(b[:1] + ["··"] * (len(b) - 1))
    lines = sorted({g["line"] for g in groups if g["line"]})
    first, last = min(lines), max(lines)
    return {"name": name, "first_line": first, "source": src[first - 1:last], "groups": groups,
            "n_bpf": len(xtext), "n_x86": len(x86), "jited_bytes": len(d["jited"]) // 2}
if __name__ == "__main__":
    out = [build(n, sys.argv[1]) for n in sys.argv[2:]]
    json.dump(out, sys.stdout, separators=(",", ":"))
