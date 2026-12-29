"""Turns tcpdump's text into the rows of the page's list.

Sequence numbers are counted from each side's first one, as tcpdump does
without -S, except that the SYN itself is 0 and data starts at 1.

  python3 read_connection.py connection.txt > ../../../../../src/figures/systems/networks/4-transport/TCP/segments/data.json
"""
import json
import re
import sys


def rows(lines):
    start, isn, out = None, {}, []
    for line in lines:
        if not line.strip():
            continue
        t = float(line.split()[0])
        start = start or t
        sent = " IP 10.0.0.1." in line
        flags = re.search(r"\[(.*?)\]", line)[1]
        seq = re.search(r"seq (\d+)(?::(\d+))?", line)
        ack = re.search(r", ack (\d+)", line)
        sack = re.search(r"sack \d+ (.*?)\]", line)
        if "S" in flags:
            isn[sent] = int(seq[1])
        row = {"ms": round((t - start) * 1000, 1), "sent": sent, "flags": flags.replace(".", "").replace("P", "")}
        if seq:
            row["seq"] = int(seq[1]) - isn[sent]
            row["end"] = int(seq[2] or seq[1]) - isn[sent]
        if ack:
            row["ack"] = int(ack[1]) - isn[not sent]
        if sack:
            row["sack"] = [[int(x) - isn[not sent] for x in b.split(":")] for b in re.findall(r"\d+:\d+", sack[1])]
        out.append(row)
    return out


if __name__ == "__main__":
    print("[\n" + ",\n".join(json.dumps(r) for r in rows(open(sys.argv[1]))) + "\n]")
