"""Compares what listens on this machine with a list of what should.

    python3 inventory.py meant.txt

It reads the tables behind `ss -ltn` and `ss -lun`, /proc/net/tcp and udp and
their twins for IPv6, and sends nothing. UDP has no listening state, so every
UDP socket counts that isn't tied to one other machine; some of these belong
to programs that only ask, and are gone a moment later. meant.txt has one
"tcp address:port" or "udp address:port" on each line, then a word on what it
is for. An address of * stands for every address of the machine.
"""

import ipaddress
import os
import struct
import sys


def listening():
    found = set()
    for kind, waits in (("tcp", "0A"), ("tcp6", "0A"), ("udp", "07"), ("udp6", "07")):
        table = f"/proc/net/{kind}"
        if not os.path.exists(table):  # no IPv6 on this kernel
            continue
        for row in open(table).readlines()[1:]:
            local, state = row.split()[1], row.split()[3]
            if state != waits:
                continue
            raw, port = local.split(":")
            words = [raw[i:i + 8] for i in range(0, len(raw), 8)]
            packed = b"".join(struct.pack("=I", int(w, 16)) for w in words)
            address = ipaddress.ip_address(packed)
            shown = "*" if address.is_unspecified else str(address)
            found.add(f"{kind[:3]} {shown}:{int(port, 16)}")
    return found


def compare(found, meant):
    for a in sorted(found | set(meant)):
        if a not in meant:
            yield f"{a:<20} not on the list"
        elif a not in found:
            yield f"{a:<20} {meant[a]}, silent"
        else:
            yield f"{a:<20} {meant[a]}"


if __name__ == "__main__":
    with open(sys.argv[1]) as f:
        rows = [line.split(None, 2) for line in f if line.strip()]
    print("\n".join(compare(listening(), {f"{kind} {a}": why.strip() for kind, a, why in rows})))
