"""The counts the note quotes from the whole data set.

Usage: python3 -I flights.py DATA_DIR LOG > counts.txt
DATA_DIR is the data/ folder of the PyPI package nycflights13 0.0.3. LOG is
written: one scheduled flight per line with seven fields, for mapreduce.sh.
"""
import collections, csv, io, os, sys, zipfile
from itertools import groupby

data, log = sys.argv[1:3]
with zipfile.ZipFile(os.path.join(data, "flights.csv.zip")) as z:
    lines = z.read("flights.csv").decode().splitlines()
rows = list(csv.DictReader(lines))
with open(log, "w") as f:
    for r in rows:
        t = r["dep_time"]
        t = "--:--" if t in ("", "NA") else f"{int(t) // 100:02}:{int(t) % 100:02}"
        print(f"{int(r['month']):02}-{int(r['day']):02}", t, r["carrier"], r["flight"], r["tailnum"] or "NA", r["origin"], r["dest"], file=f)

n = len(rows)
dest = [r["dest"] for r in rows]
runs = [(len(list(g)), k) for k, g in groupby(dest)]
print("flights", n, "destinations", len(set(dest)))
print("top five", collections.Counter(dest).most_common(5))
print("uniq -c without sort:", len(runs), "lines, longest", sorted(runs, reverse=True)[:2])
left = [r["dest"] for r in rows if r["dep_time"] not in ("", "NA")]
print("without a departure time:", n - len(left), "; top two of the others", collections.Counter(left).most_common(2))
print("lines sent by 8 map tasks that count first:", sum(len(set(dest[i * n // 8:(i + 1) * n // 8])) for i in range(8)))

with open(os.path.join(data, "planes.csv")) as f:
    planes = f.read().splitlines()[1:]
plane = {l.split(",", 1)[0]: l for l in planes}
joined = [l + "," + plane[r["tailnum"]] for l, r in zip(lines[1:], rows) if r["tailnum"] in plane]
print("flights joined with planes:", len(joined), "rows,", sum(map(len, joined)) + len(joined), "bytes; flights alone", sum(map(len, lines[1:])) + n)
makers = collections.Counter(p[22] for p in csv.reader(joined))
print("makers as written:", len(makers), makers.most_common(6))
first = collections.Counter()
for k, c in makers.items():
    first[k.split()[0]] += c
print("makers by first word:", len(first), first.most_common(6))

# What the join left out, and what it matched by mistake.
seats = {k: int(p[6]) for k, p in ((r[0], r) for r in csv.reader(planes))}
lost = [r for r in rows if r["tailnum"] not in plane]
print("flights the join drops:", len(lost), "of", n, collections.Counter(r["carrier"] for r in lost).most_common(5))
american = collections.Counter(plane[r["tailnum"]].split(",")[3] for r in rows if r["carrier"] == "AA" and r["tailnum"] in plane)
print("American's flights that match:", sum(american.values()), "Boeing", american["BOEING"], "Airbus", sum(c for k, c in american.items() if "AIRBUS" in k))
envoy = collections.Counter(tuple(plane[r["tailnum"]].split(",")[i] for i in (0, 3, 4)) for r in rows if r["carrier"] == "MQ" and r["tailnum"] in plane)
print("Envoy's flights that match:", sum(envoy.values()), envoy.most_common())
# If American's missing flights were like its matched ones, and Airbus got every flight of the others but Envoy
# that found no plane, or one with fewer than ten seats.
gone = collections.Counter(r["carrier"] for r in lost)
wrong = sum(seats.get(r["tailnum"], 99) < 10 and r["carrier"] not in ("AA", "MQ") for r in rows)
print("Boeing then", round(first["BOEING"] + gone["AA"] * american["BOEING"] / sum(american.values())), "Airbus at most", first["AIRBUS"] + len(lost) - gone["AA"] - gone["MQ"] + wrong)
small = collections.Counter(r["tailnum"] for r in rows if seats.get(r["tailnum"], 99) < 10)
print("flights matched to planes with under 10 seats:", sum(small.values()), "; most often", [(c, plane[k]) for k, c in small.most_common(3)])
