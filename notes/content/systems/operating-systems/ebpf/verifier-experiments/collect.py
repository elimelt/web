"""Reads what the two kernels printed and writes the recorded data the page uses.

  python3 collect.py OUT    # OUT is the folder run.sh filled
writes counts.json (verdict and processed instructions of every program) here,
and rulings.json and walks.json into the folder named by FIGURES, or here.
"""
import json
import os
import re
import sys

OUT = sys.argv[1]
HERE = os.path.dirname(os.path.abspath(__file__))
FIGURES = os.environ.get("FIGURES", HERE)
KERNELS = {"6.18": "here.txt", "7.4": "v7.4.txt"}


def read(path):
    programs, name = {}, None
    for line in open(path, errors="replace"):
        head = re.search(r"@@ (\S+) (ACCEPT|REJECT) (\d+)", line)
        if head:
            name = head[1]
            programs[name] = {"loads": head[2] == "ACCEPT", "log": []}
        elif name:
            programs[name]["log"].append(line.rstrip())
            count = re.match(r"processed (\d+) insns", line)
            if count:
                programs[name]["processed"] = int(count[1])
    return programs


logs = {kernel: read(os.path.join(OUT, file)) for kernel, file in KERNELS.items()}
STEP = re.compile(r"^(\d+): \([0-9a-f]{2}\) (.*?)(?:\s+; (.*))?$")


def walked(log):
    """The log from the first executed instruction on, without the listings before it."""
    start = next(n for n, line in enumerate(log) if line.startswith("0: R1=ctx()"))
    return log[start:]


def registers(text):
    """'R1=scalar(a,b) R2=5' as a dictionary."""
    found, depth, word = {}, 0, ""
    for ch in (text or "") + " ":
        depth += (ch == "(") - (ch == ")")
        if ch == " " and depth == 0:
            if "=" in word:
                name, value = word.split("=", 1)
                found[name] = value
            word = ""
        else:
            word += ch
    return found


def ruling(name):
    """One table lookup: its instructions, and per kernel the note on r1 before its use."""
    out = {}
    for kernel, programs in logs.items():
        p = programs[name]
        code, note, first = [], {}, True
        for line in walked(p["log"]):
            step = STEP.match(line)
            state = re.match(r"^(\d+): (R\d.*)$", line)
            if line.startswith("from "):
                first = False
            if step and first:
                code.append(step[2].strip())
                note.update(registers(step[3]))
            elif state and first:
                note.update(registers(state[2]))
        out[kernel] = {"loads": p["loads"], "r1": note["R1"]}
        if not p["loads"]:
            says = [l for l in p["log"] if re.match(r"(math between|invalid|R\d .*(invalid|min value))", l)]
            out[kernel]["says"] = says[0]
        full = [m[1].strip() for l in p["log"] if (m := re.match(r"^\s+\d+: (?:[0-9.]{10} )?\([0-9a-f]{2}\) (.*?)(?:\s+//.*|\s+;.*)?$", l))]
        out.setdefault("code", full[: next(n for n, c in enumerate(full) if c == "exit") + 1])
    return out


rulings = {n.removeprefix("table:"): ruling(n) for n in logs["6.18"] if n.startswith("table:")}


def walks(name):
    """The walks through one program: where each begins and ends, and what r5 was."""
    rows, ids = [], []
    for line in walked(logs["6.18"][name]["log"]):
        step, away = STEP.match(line), re.match(r"^from (\d+) to (\d+): (safe)?", line)
        seen = re.search(r"R5=P?(\d+)", line)
        if away:
            rows.append({"from": int(away[1]), "at": [], "r5": None, "joins": int(away[2]) if away[3] else None})
        if not rows:
            rows.append({"from": None, "at": [], "r5": None, "joins": None})
        if step:
            rows[-1]["at"].append(int(step[1]))
        if seen:
            rows[-1]["r5"] = int(seen[1])
        stop = re.match(r"^(\d+): safe", line)
        if stop:
            rows[-1]["joins"] = int(stop[1])
    # the kernel counts an instruction before it looks for an old state there
    for r in rows:
        r["n"] = len(r["at"]) + (r["joins"] is not None)
    assert sum(r["n"] for r in rows) == logs["6.18"][name]["processed"], name
    return [{"from": r["from"], "first": r["at"][0] if r["at"] else r["joins"], "last": r["at"][-1] if r["at"] else None,
             "joins": r["joins"], "r5": r["r5"], "n": r["n"]} for r in rows]


drawn = {n.removeprefix("paths:"): walks(n) for n in logs["6.18"] if re.match(r"paths:[1-5]:(store|index)", n)}
counts = {n: {k: [p[n]["loads"], p[n]["processed"]] for k, p in logs.items()} for n in logs["6.18"]}


def write(folder, name, data):
    with open(os.path.join(folder, name), "w") as f:
        f.write("{\n" + ",\n".join(f"{json.dumps(k)}: {json.dumps(v)}" for k, v in data.items()) + "\n}\n")


write(HERE, "counts.json", counts)
write(FIGURES, "rulings.json", rulings)
write(FIGURES, "walks.json", drawn)
