# Independent reference for the blocking/nonblocking ordering figure, written
# as an event scheduler in the IEEE 1800 stratified style: at each rising
# edge the always_ff process runs in the active region, a blocking
# assignment writes the variable immediately, a nonblocking assignment puts
# (variable, value) on the NBA queue, and the NBA region applies the queue in
# order once the active region is empty. Prints the register traces of all
# 3! orders x 2^3 operator choices for d = 1, 0, 1, 1, plus the flip-flop each
# register loads from (by tracking signal names instead of values).
#   python3 -I nba-order.gen.py > nba-order.fixture.json
import itertools, json

STMTS = [("q1", "d"), ("q2", "q1"), ("q3", "q2")]
D = ["1", "0", "1", "1"]

def edge(order, ops, store):
    active = [("proc", list(order))]
    nba_queue = []
    while active:
        _, stmts = active.pop(0)
        for i in stmts:
            lhs, rhs = STMTS[i]
            value = store[rhs]
            if ops[i] == "=":
                store[lhs] = value
            else:
                nba_queue.append((lhs, value))
    for lhs, value in nba_queue:  # NBA region
        store[lhs] = value
    return store

out = []
for order in itertools.permutations(range(3)):
    for ops in itertools.product(["=", "<="], repeat=3):
        store = {"d": "x", "q1": "x", "q2": "x", "q3": "x"}
        tr = []
        for v in D:
            store["d"] = v
            store = edge(order, ops, store)
            tr.append(store["q1"] + store["q2"] + store["q3"])
        names = edge(order, ops, {"d": "d", "q1": "q1", "q2": "q2", "q3": "q3"})
        out.append({"order": "".join(map(str, order)), "ops": ",".join(ops), "trace": tr,
                    "src": [names["q1"], names["q2"], names["q3"]]})
print(json.dumps(out))
