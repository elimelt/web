"""Records 1,200 random orders of moves on real sockets into moves.txt.

Run as root: python3 record_moves.py (it uses a network namespace of its own).
The figure's model must give the same results: see lab/model.test.ts.
"""
import os, random, subprocess

NS = "tcp-receive-and-wakeups-moves"
here = os.path.dirname(os.path.abspath(__file__))
rnd = random.Random(4)

lines = []
for i in range(1200):
    mode = ("level", "edge", "oneshot")[i % 3]
    moves, closed = "", False
    # some orders favour the sleeping calls, others the arrivals
    weights = rnd.choice([(3, 4, 3, 2, 1), (2, 6, 3, 1, 1), (4, 3, 2, 2, 2)])
    for _ in range(rnd.randint(4, 14)):
        m = rnd.choices("awrdm", weights)[0]
        if m == "a" and closed:
            continue
        moves += m
        if not closed and rnd.random() < 0.08:
            moves, closed = moves + "f", True
    lines.append(f"{mode} {moves}")

subprocess.run(["gcc", "-O2", "-Wno-unused-result", "-o", "/tmp/trw/moves", f"{here}/moves.c", "-lpthread"], check=True)
subprocess.run(["ip", "netns", "add", NS], check=True)
try:
    subprocess.run(["ip", "-n", NS, "link", "set", "lo", "up"], check=True)
    out = subprocess.run(["ip", "netns", "exec", NS, "/tmp/trw/moves"], input="\n".join(lines) + "\n", capture_output=True, text=True, timeout=100, check=True).stdout
finally:
    subprocess.run(["ip", "netns", "del", NS])
assert len(out.splitlines()) == len(lines)
open(f"{here}/moves.txt", "w").write(out)
