"""Reads raw/*.txt into runs.json: every DHCP message with its time.

Times are seconds since the Request that started the first lease. Run from
this directory: python3 summarize.py
"""
import glob
import json
import os
import re

HEAD = re.compile(r"^(\d+\.\d+) (\S+) > ([0-9a-f:]{17}|Broadcast).*ethertype IPv4")
ADDR = re.compile(r"^\s+(\d+\.\d+\.\d+\.\d+)\.(\d+) > (\d+\.\d+\.\d+\.\d+)\.(\d+): BOOTP")


def messages(path):
    out = []
    for line in open(path):
        if m := HEAD.match(line):
            out.append({"t": float(m[1]), "mac": m[3]})
        elif m := ADDR.match(line):
            out[-1] |= {"src": m[1], "dst": m[3]}
        elif m := re.search(r"DHCP-Message \(53\), length 1: (\w+)", line):
            out[-1]["type"] = m[1]
        elif m := re.search(r"Lease-Time \(51\), length 4: (\d+)", line):
            out[-1]["lease"] = int(m[1])
    return [m for m in out if "type" in m]


def main():
    runs = {}
    for path in sorted(glob.glob("raw/*.txt")):
        if path.endswith(".events.txt") or not os.path.exists(path[:-4] + ".events.txt"):
            continue
        name = path[4:-4]
        seen = messages(path)
        start = next(m["t"] for m in seen if m["type"] == "Request")
        events = dict(re.findall(r"^(client started|server down|server back) (\S+)", open(f"raw/{name}.events.txt").read(), re.M))
        runs[name] = {
            "lease": next(m["lease"] for m in seen if "lease" in m),
            **{k.split()[1]: round(float(v) - start, 2) for k, v in events.items() if k != "client started"},
            "messages": [[round(m["t"] - start, 2), m["type"], m["src"], m["dst"]] for m in seen],
        }
    with open("runs.json", "w") as f:
        f.write("{\n" + ",\n".join(f"{json.dumps(k)}: {json.dumps(v)}" for k, v in runs.items()) + "\n}\n")


if __name__ == "__main__":
    main()
