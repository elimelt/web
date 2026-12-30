"""Compares what listens on this machine with a list of what should.

    python3 inventory.py meant.txt

It reads the tables that `ss -ltn` prints, /proc/net/tcp and tcp6, and sends
nothing. meant.txt has one address:port on each line, then a word on what it
is for. An address of * stands for every address of the machine.
"""

import ipaddress
import os
import struct
import sys


def listening():
    found = set()
    for table in ("/proc/net/tcp", "/proc/net/tcp6"):
        if not os.path.exists(table):  # no IPv6 on this kernel
            continue
        for row in open(table).readlines()[1:]:
            local, state = row.split()[1], row.split()[3]
            if state != "0A":  # LISTEN
                continue
            raw, port = local.split(":")
            words = [raw[i:i + 8] for i in range(0, len(raw), 8)]
            packed = b"".join(struct.pack("=I", int(w, 16)) for w in words)
            address = ipaddress.ip_address(packed)
            shown = "*" if address.is_unspecified else str(address)
            found.add(f"{shown}:{int(port, 16)}")
    return found


def compare(found, meant):
    for a in sorted(found | set(meant)):
        if a not in meant:
            yield f"{a:<16} not on the list"
        elif a not in found:
            yield f"{a:<16} {meant[a]}, silent"
        else:
            yield f"{a:<16} {meant[a]}"


if __name__ == "__main__":
    with open(sys.argv[1]) as f:
        rows = [line.split(None, 1) for line in f if line.strip()]
    print("\n".join(compare(listening(), {a: why.strip() for a, why in rows})))
