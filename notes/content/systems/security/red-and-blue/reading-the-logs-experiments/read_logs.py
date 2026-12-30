"""Reads the four recorded logs and prints every number the note takes from them, as facts.json."""
import json, statistics
from collections import Counter
from datetime import datetime
from pathlib import Path

HERE = Path(__file__).parent
SOURCES = ["login", "web", "files", "proxy"]
KEYS = ("req=", "by=", "from=", "ses=", "do=", "desk=", "status=", "bytes=", "client=", "user=", "ok=", "read=", "to=", "up=", "down=", "secs=")


def parse(line):
    when, *words = line.split(" ")
    fields, key = {}, None
    for w in words:
        if w.startswith(KEYS):
            key, value = w.split("=", 1)
            fields[key] = value
        else:  # "do=page /orders" has a space in it
            fields[key] += " " + w
    return datetime.fromisoformat(when), fields


logs = {s: [parse(l) for l in (HERE / "evening" / f"{s}.txt").read_text().splitlines()] for s in SOURCES}
clock = lambda t: f"{t:%H:%M:%S}"
web_at = {f["req"]: t for t, f in logs["web"]}
drift = [(web_at[f["req"]] - t).total_seconds() for t, f in logs["files"] if "req" in f]
login_drift = [(web_at[f["req"]] - t).total_seconds() for t, f in logs["login"]]

odd = "tallow.example"
calls = [(t, f) for t, f in logs["proxy"] if f["to"] == odd]
small = [(t, f) for t, f in calls if int(f["up"]) < 1000]
big = max(calls, key=lambda c: int(c[1]["up"]))
gaps = [(b[0] - a[0]).total_seconds() for a, b in zip(small, small[1:])]
desk = calls[0][1]["client"]
opened = [(t, f) for t, f in logs["web"] if f.get("desk") == desk]
[(open_at, opening)] = opened
[(in_at, signed)] = [(t, f) for t, f in logs["login"] if f.get("ses") == opening["ses"]]
[(_, front)] = [(t, f) for t, f in logs["web"] if f["req"] == signed["req"]]
stranger = front["from"]
tries = [(t, f) for t, f in logs["web"] if f["from"] == stranger and f["do"] == "sign-in"]
names = {f["user"] for t, f in logs["login"] if f["req"] in {x["req"] for _, x in tries}}
reads = [(t, f) for t, f in logs["files"] if f["client"] == desk and 20 <= t.hour < 21]
others = Counter(f["to"] for t, f in logs["proxy"] if f["client"] == desk)
uploads = sorted(((int(f["up"]), f["to"], f["client"]) for t, f in logs["proxy"]), reverse=True)[:3]

facts = {
    "lines": {s: len(logs[s]) for s in SOURCES}, "all": sum(map(len, logs.values())),
    "shared_requests": len(drift), "files_behind_s": statistics.median(drift), "files_behind_range_s": [min(drift), max(drift)],
    "shared_from_to": [clock(min(web_at[f["req"]] for _, f in logs["files"] if "req" in f)), clock(max(web_at[f["req"]] for _, f in logs["files"] if "req" in f))],
    "login_shared": len(login_drift), "login_against_web_s": [min(login_drift), max(login_drift)],
    "machines_calling_it": sorted({f["client"] for _, f in calls}), "small_calls": len(small), "first_call": clock(small[0][0]), "last_call": clock(small[-1][0]),
    "gap_s": [min(gaps), max(gaps)], "small_up": [min(int(f["up"]) for _, f in small), max(int(f["up"]) for _, f in small)],
    "big_call": clock(big[0]), "big_up": int(big[1]["up"]), "largest_uploads": uploads, "desk": desk, "desk_calls": others,
    "desk_opened": clock(open_at), "session": opening["ses"], "signed_in": clock(in_at), "user": signed["user"], "request": signed["req"],
    "stranger": stranger, "first_try": clock(tries[0][0]), "wrong": sum(f["status"] == "403" for _, f in tries), "names_tried": sorted(names),
    "reads": len(reads), "first_read_as_written": clock(reads[0][0]), "last_read_as_written": clock(reads[-1][0]), "read_bytes": sum(int(f["bytes"]) for _, f in reads),
    "folders_read": sorted({f["read"].split("/")[1] for _, f in reads}),
    "wrong_by_user": Counter(f["user"] for _, f in logs["login"] if f["ok"] == "no"),
    "tenth_wrong": clock([t for t, f in tries if f["status"] == "403"][9]),
    "unknown_name_at": [clock(t) for t, f in logs["login"] if f["user"] == "(unknown)"],
    "last_own_page": clock([t for t, f in logs["web"] if f["from"] == desk][-1]),
    "upload_over_read": round((int(big[1]["up"]) - sum(int(f["bytes"]) for _, f in reads)) / sum(int(f["bytes"]) for _, f in reads), 5),
    "own_sign_in": [clock(t) for t, f in logs["login"] if f["user"] == signed["user"] and f["ok"] == "yes"],
}
(HERE / "facts.json").write_text(json.dumps(facts, indent=1) + "\n")
print(json.dumps(facts, indent=1))
