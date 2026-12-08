#!/usr/bin/env python3
"""Converts the ftrace text recorded by trace.sh into the figure's data.

  python3 parse_trace.py TRACEDIR OUTDIR    (writes OUTDIR/figure.json and OUTDIR/figure_fixtures.json)

TRACEDIR holds runs named <scenario>-<run>.txt. For each scenario the run
with the median duration is kept for the figure. Thread names: the process's
first thread is "main", threads it creates are W1, W2, ... (lifecycle) or B
(pingpong); pid 0 is "idle"; any other task keeps its command name.

figure_fixtures.json holds, for each kept run, the state intervals of every
thread, computed here independently of the figure's TypeScript model, and
the wakeup-to-run latencies of every run, which summarize.py reports.
"""
import json
import re
import sys
from pathlib import Path

LINE = re.compile(r"^\s*(?P<comm>.+?)-(?P<pid>\d+)\s+\[(?P<cpu>\d+)\]\s+(?P<flags>\S+)\s+(?P<ts>\d+\.\d+): (?P<ev>\w+): (?P<rest>.*)$")
KV = re.compile(r"(\w+)=(\S+)")


def parse(path):
    raw = []
    for line in Path(path).read_text().splitlines():
        m = LINE.match(line)
        if m:
            raw.append(m.groupdict())
    t0 = next(float(r["ts"]) for r in raw if r["ev"] == "tracing_mark_write" and r["rest"] == "start")
    main_pid = next(int(r["pid"]) for r in raw if r["rest"] == "start")
    names = {main_pid: "main", 0: "idle"}
    scenario = Path(path).name.split("-")[0]
    events = []
    nchild = 0

    def name(pid, comm):
        return names.get(pid, comm)

    for r in raw:
        t = round((float(r["ts"]) - t0) * 1e6)
        cpu = int(r["cpu"])
        cur = name(int(r["pid"]), r["comm"])
        ev, rest = r["ev"], r["rest"]
        kv = dict(KV.findall(rest))
        if ev == "tracing_mark_write":
            events.append({"t": t, "c": cpu, "k": "mark", "th": cur, "text": rest})
        elif ev == "sched_process_fork":
            nchild += 1
            child = int(kv["child_pid"])
            names[child] = f"W{nchild}" if scenario == "lifecycle" else "B"
            events.append({"t": t, "c": cpu, "k": "fork", "th": cur, "child": names[child]})
        elif ev in ("sched_wakeup", "sched_wakeup_new"):
            pid = int(kv["pid"])
            e = {"t": t, "c": cpu, "k": "new" if ev == "sched_wakeup_new" else "wake",
                 "th": name(pid, kv["comm"]), "by": cur, "to": int(kv["target_cpu"])}
            if r["flags"][2] in "hH":
                e["irq"] = True  # recorded inside a hardware interrupt handler
            events.append(e)
        elif ev == "sched_switch":
            prev = name(int(kv["prev_pid"]), kv["prev_comm"])
            nxt = name(int(re.search(r"next_pid=(\d+)", rest).group(1)), re.search(r"next_comm=(.+?) next_pid", rest).group(1))
            events.append({"t": t, "c": cpu, "k": "switch", "prev": prev, "state": kv["prev_state"], "next": nxt})
        elif ev == "sched_process_exit":
            events.append({"t": t, "c": cpu, "k": "exit", "th": cur})
        elif ev == "sched_migrate_task":
            events.append({"t": t, "c": cpu, "k": "migrate", "th": name(int(kv["pid"]), kv["comm"]),
                           "from": int(kv["orig_cpu"]), "to": int(kv["dest_cpu"])})
    end = next(e["t"] for e in events if e["k"] == "mark" and e["text"] == "end")
    ours = [n for n in names.values() if n != "idle"]
    return {"threads": ours, "end": end, "events": events}


def intervals(run):
    """State of each of our threads over time, from the events alone:
    READY after creation, a wakeup or a preemption; RUNNING (on a CPU) after
    being switched in; WAITING after switching out in sleep state S or D;
    FINISHED after switching out dead (X). A thread is INIT from its fork to
    its first wakeup."""
    ours = set(run["threads"])
    state = {"main": ("RUNNING", next(e["c"] for e in run["events"]))}
    since = {"main": 0}
    out = []

    def go(th, st, t):
        if th in state and state[th] != st:
            out.append({"th": th, "state": state[th][0], "cpu": state[th][1], "from": since[th], "to": t})
        if th not in state or state[th] != st:
            state[th], since[th] = st, t

    for e in run["events"]:
        k, t = e["k"], e["t"]
        if k == "fork":
            go(e["child"], ("INIT", None), t)
        elif k in ("new", "wake") and e["th"] in ours:
            go(e["th"], ("READY", None), t)
        elif k == "switch":
            if e["prev"] in ours:
                s = e["state"]
                st = "READY" if s.startswith("R") else "FINISHED" if s in ("X", "Z") else "WAITING"
                go(e["prev"], (st, None), t)
            if e["next"] in ours:
                go(e["next"], ("RUNNING", e["c"]), t)
    for th, st in state.items():
        out.append({"th": th, "state": st[0], "cpu": st[1], "from": since[th], "to": max(run["end"], since[th])})
    out.sort(key=lambda x: (x["th"], x["from"]))
    return out


def wake_latencies(run):
    """Microseconds from each wakeup of one of our threads to its next switch-in."""
    ours, pending, lat = set(run["threads"]), {}, []
    for e in run["events"]:
        if e["k"] in ("wake", "new") and e["th"] in ours:
            pending.setdefault(e["th"], e)
        elif e["k"] == "switch" and e["next"] in pending:
            w = pending.pop(e["next"])
            lat.append({"th": e["next"], "t": w["t"], "us": e["t"] - w["t"], "remote": w["c"] != e["c"]})
    return lat


def main():
    d, out = Path(sys.argv[1]), Path(sys.argv[2])
    runs = {}
    for p in sorted(d.glob("*.txt")):
        scen = p.stem.rsplit("-", 1)[0]
        runs.setdefault(scen, []).append(parse(p))
    figure, fixtures = {}, {}
    for scen, rs in sorted(runs.items()):
        order = sorted(range(len(rs)), key=lambda i: rs[i]["end"])
        keep = rs[order[len(rs) // 2]]
        figure[scen] = keep
        fixtures[scen] = {
            "kept_run": order[len(rs) // 2],
            "intervals": intervals(keep),
            "runs": [{"end": r["end"], "wake": wake_latencies(r)} for r in rs],
        }
    (out / "figure_fixtures.json").write_text(json.dumps(fixtures, indent=1) + "\n")
    (out / "figure.json").write_text(json.dumps(figure, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
