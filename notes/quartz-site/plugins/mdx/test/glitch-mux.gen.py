# Independent reference for the multiplexer glitch figure: a time-stepped
# gate simulator written separately from model.ts. Each gate remembers the
# input values it last evaluated and at most one scheduled output update;
# at each nanosecond the due updates are applied, then every gate whose
# inputs differ from what it last saw re-evaluates, drops its scheduled
# update (inertial delay) and schedules the new value if it differs from
# its output. Prints the change lists of every signal for the unit-delay
# circuit and for 200 random delay assignments with and without the
# consensus gate.
#   python3 -I glitch-mux.gen.py > glitch-mux.fixture.json
import json, random

RISE, END = 16, 34
GATES = [  # name, function, inputs, output
    ("g1", lambda a: 1 - a[0], ["SEL"], "SELN"),
    ("a1", lambda a: a[0] & a[1], ["I", "SEL"], "w0"),
    ("a2", lambda a: a[0] & a[1], ["SELN", "J"], "w1"),
    ("a3", lambda a: a[0] & a[1], ["I", "J"], "w3"),
    ("o1", lambda a: max(a), ["w0", "w1", "w3"], "w2"),
    ("n1", lambda a: 1 - a[0], ["w2"], "VN"),
    ("g3", lambda a: 1 - a[0], ["VN"], "V"),
]

def run(delays, consensus):
    gates = []
    for name, f, ins, out in GATES:
        if name == "a3" and not consensus:
            continue
        if name == "o1" and not consensus:
            ins = ["w0", "w1"]
        gates.append((name, f, ins, out))
    val = {"SEL": 1, "I": 1, "J": 1, "SELN": 0, "w0": 0, "w1": 0, "w3": 0, "w2": 0, "VN": 0, "V": 0}
    for _ in range(10):
        for name, f, ins, out in gates:
            val[out] = f([val[i] for i in ins])
    init = dict(val)
    seen = {name: [val[i] for i in ins] for name, f, ins, out in gates}
    sched = {}
    changes = {k: [] for k in val}
    for t in range(END + 1):
        if t == 0 and val["SEL"] != 0:
            val["SEL"] = 0; changes["SEL"].append([t, 0])
        if t == RISE and val["SEL"] != 1:
            val["SEL"] = 1; changes["SEL"].append([t, 1])
        for name, f, ins, out in gates:
            if name in sched and sched[name][0] == t:
                _, v = sched.pop(name)
                if val[out] != v:
                    val[out] = v; changes[out].append([t, v])
        for name, f, ins, out in gates:
            now = [val[i] for i in ins]
            if now == seen[name]:
                continue
            seen[name] = now
            v = f(now)
            sched.pop(name, None)
            if v != val[out]:
                sched[name] = (t + delays[name], v)
    # compact form: initial value, then time:value for each change
    return {k: " ".join([str(init[k])] + [f"{t}:{v}" for t, v in changes[k]]) for k in val}

rng = random.Random(369)
cases = [{"delays": "1111111", "consensus": False}, {"delays": "1111111", "consensus": True}]
for _ in range(200):
    cases.append({"delays": "".join(str(rng.randint(1, 3)) for _ in range(7)), "consensus": rng.random() < 0.3})
names = [g[0] for g in GATES]
for c in cases:
    c["waves"] = run(dict(zip(names, map(int, c["delays"]))), c["consensus"])
print(json.dumps(cases))
