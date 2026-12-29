"""Records the terminal session that the note prints, in raw/session.txt.
Two edits: tcpdump's lines are folded after "length 42:" to fit a phone, and ping's
closing statistics are left out."""
import pathlib
import subprocess
import time

from lab import FAR, Lan

lan = Lan(900, far=True)
out = []


def do(h, cmd, keep=lambda line: True):
    text = lan.run(h, cmd, check=False)
    out.append(f"{h}$ {cmd}")
    out.extend(line for line in text.splitlines() if line.strip() and keep(line))


def answers(line):
    return "bytes from" in line or "Unreachable" in line


dump = lan.popen("laptop", ["tcpdump", "-nqte", "arp"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
time.sleep(1.5)
do("laptop", "ip neigh")
do("laptop", "ping -c 1 10.0.0.9", answers)
do("laptop", "ip neigh")
time.sleep(1)
out.append("")
out.append("laptop$ tcpdump -nqte arp")
mark = len(out)
out.append("")
do("printer", "ip neigh")
out.append("")
dump.terminate()
seen = dump.communicate()[0].splitlines()
out[mark:mark] = [x for line in seen for x in line.replace("length 42: ", "length 42:\n  ", 1).splitlines()]
do("laptop", f"ping -c 1 {FAR}", answers)
do("laptop", "ip neigh show 10.0.0.1")
out.append("")
do("laptop", "python3 arp.py eth0 10.0.0.2 10.0.0.9")
out.append("")
do("laptop", "ping -c 1 10.0.0.77", answers)
do("laptop", "ip neigh")
lan.close()
pathlib.Path("raw/session.txt").write_text("\n".join(out) + "\n")
print("\n".join(out))
