"""Records the terminal session that the note prints, in raw/session.txt.
Edits, to fit a phone: tcpdump's lines are folded, ping's sequence number and TTL become
"...", and its closing statistics are left out."""
import pathlib
import re
import subprocess
import time

from lab import FAR, Lan

lan = Lan(900, far=True)
out = []


def do(h, cmd, keep=lambda line: True):
    text = lan.run(h, cmd, check=False)
    out.append(f"{h}$ {cmd}")
    out.extend(re.sub(r"icmp_seq=\d+ ttl=\d+", "…", line).rstrip() for line in text.splitlines() if line.strip() and keep(line))


def answers(line):
    return "bytes from" in line or "Unreachable" in line


dump = lan.popen("laptop", ["tcpdump", "-nqte", "arp"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
time.sleep(1.5)
do("laptop", "ip neigh show dev eth0")
do("laptop", "ping -c 1 10.0.0.9", answers)
do("laptop", "ip neigh show dev eth0")
time.sleep(1)
out.append("")
out.append("laptop$ tcpdump -nqte arp")
mark = len(out)
out.append("")
do("printer", "ip neigh show dev eth0")
out.append("")
dump.terminate()
seen = dump.communicate()[0].splitlines()
fold = lambda line: line.replace(" ARP", "\n  ARP").replace(" tell", "\n  tell").replace(" is-at", "\n  is-at")
out[mark:mark] = [x for line in seen for x in fold(line).splitlines()]
do("laptop", f"ping -c 1 {FAR}", answers)
do("laptop", "ip neigh show 10.0.0.1 dev eth0")
out.append("")
do("laptop", "python3 arp.py eth0 10.0.0.2 10.0.0.9")
out.append("")
do("laptop", "ping -c 1 10.0.0.77", answers)
do("laptop", "ip neigh show dev eth0")
lan.close()
pathlib.Path("raw/session.txt").write_text("\n".join(out) + "\n")
print("\n".join(out))
