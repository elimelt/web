#!/usr/bin/env python3
"""waits.py DIR > waits.json, waits.py DIR stacks > stacks.json: reads the consoles that record.sh kept. DIR holds MODEL.CLASS.TRY.txt files, one a boot.
A row is one call: [when the timer fired, how long the woken task waited, how it was let in, what the call was
doing], in microseconds of the guest's clock from the start of the call."""
import json, os, re, sys

# The innermost of these names on the stack at the switch is the rule that allowed it.
RULES = {"__cond_resched": "check", "preempt_schedule_irq": "interrupt", "preempt_schedule": "enable",
         "preempt_schedule_common": "enable", "exit_to_user_mode_loop": "user", "irqentry_exit_to_user_mode": "user"}
# What the call was doing: the innermost of these.
PHASES = {"unpin_user_pages": "release", "__get_user_pages": "pin", "pin_user_pages_remote": "pin",
          "process_vm_rw_core": "copy", "exit_to_user_mode_loop": "user", "irqentry_exit_to_user_mode": "user"}

def calls(path):
    out, cur, stack = [], None, None
    for line in open(path, errors="replace"):
        if "<stack trace>" in line:
            stack = cur["stack"] if cur and "to" in cur and not cur["stack"] else None
            continue
        if line.startswith(" => "):
            if stack is not None: stack.append(line[4:].strip().split(".")[0])
            continue
        m = re.match(r"\s+\S+-\d+\s+\[000\] \S+\s+([\d.]+): (\S+): ?(.*)", line)
        if not m: continue
        t, event, rest = round(float(m[1]) * 1e6), m[2], m[3]
        if event == "tracing_mark_write":
            if rest.startswith("offset"):
                cur = {"offset": int(rest.split()[1]), "stack": [], "ticks": []}
                out.append(cur)
            elif cur and rest == "enter": cur["enter"] = t
            elif cur and rest == "leave": cur["leave"] = t - cur["enter"]
            elif cur and rest == "probe runs" and "ran" not in cur: cur["ran"] = t - cur["enter"]
        elif cur and "enter" in cur:
            if event == "sched_waking" and "comm=init" in rest and "pid=1 " not in rest and "woken" not in cur: cur["woken"] = t - cur["enter"]
            if event == "local_timer_entry" and "leave" not in cur and t % 4000 < 4: cur["ticks"].append(t - cur["enter"])
            if event == "sched_switch" and "prev_pid=1 " in rest and "next_comm=init" in rest and "woken" in cur and "to" not in cur: cur["to"] = t
    # The first three calls are warm-up; at 9.4 ms the shortest call is already over.
    return [c for c in out if 0 <= c["offset"] < 9400000]

def first(names, stack): return next((names[f] for f in stack if f in names), "?")

def stacks(d, at=500000):
    """The three stacks that open the page: from the function that called the scheduler down to the copy loop."""
    out = []
    for kernel, run in (("none", "none.fair.0"), ("full", "full.fair.0"), ("lazy", "lazy.fair.0")):
        c = next(c for c in calls(f"{d}/{run}.txt") if c["offset"] == at)
        top = next(i for i, f in enumerate(c["stack"]) if f in RULES)
        out.append({"kernel": kernel, "wait": c["ran"] - c["woken"], "rule": c["stack"][top],
                    "stack": c["stack"][top:c["stack"].index("process_vm_rw_core") + 1]})
    return out

if __name__ == "__main__":
    if sys.argv[2:] == ["stacks"]:
        print(json.dumps(stacks(sys.argv[1]), indent=1)); sys.exit()
    runs = {}
    for name in sorted(os.listdir(sys.argv[1])):
        cs = calls(os.path.join(sys.argv[1], name))
        if not cs: print("no calls in", name, file=sys.stderr); continue
        rows = [[c["woken"], c["ran"] - c["woken"], first(RULES, c["stack"]), first(PHASES, c["stack"])] for c in cs]
        waits = sorted(r[1] for r in rows)
        runs[name[:-4]] = {"ends": sorted(c["leave"] for c in cs)[len(cs) // 2], "ticks": sorted(c["ticks"] for c in cs)[len(cs) // 2],
                           "median": waits[len(waits) // 2], "max": waits[-1], "rows": rows}
        print(f"{name:24} n {len(rows)} median {waits[len(waits)//2]:5} max {waits[-1]:5} ends {runs[name[:-4]]['ends']}", {k: sum(r[2] == k for r in rows) for k in set(r[2] for r in rows)}, file=sys.stderr)
    print("{" + ",\n".join(f'"{k}":{json.dumps(v, separators=(",", ":"))}' for k, v in runs.items()) + "}")
