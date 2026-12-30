"""Runs random step programs on the kernel; the figure's model is tested on them.

gcc -O2 step_faults.c -o step_faults && python3 step_faults.py > step_faults_results.json
"""
import json, platform, random, subprocess, sys

R = random.Random(11)
SEEN = ["rawa", "wara", "wafxF-wa", "wafxWawa", "rafxRa", "wadara", "wafxRaF-wawa"]


def program():
    out, child = "", False
    for _ in range(R.randint(3, 9)):
        op = R.choice("rwwdRWWDF" if child else "rwwdf")
        if op == "f": out += "fx"; child = True
        elif op == "F": out += "Fx"; child = False
        else: out += op + R.choice("aht")
    return out


runs = {}
for p in [s.replace("-", "x") for s in SEEN] + [program() for _ in range(600)]:
    line = subprocess.run(["./step_faults", p], capture_output=True, text=True, check=True).stdout
    runs[p] = [int(x) for x in line.split()]
json.dump({"kernel": platform.release(), "pages": 512, "runs": runs}, sys.stdout, separators=(",", ":"))
print()
