"""What may the survivors of a commit protocol decide?

A state is what four machines have on record: coordinator K first, then
databases A, B, C. Every state the rules can reach is a past that may
have happened. test_survivors.py checks this file against modelcheck.py,
which was written separately and sends real messages.

Run:  python3 survivors.py
"""

UNDECIDED = ("ask", "new", "new", "new")


def always(s, up):
    return True


def all_yes(s, up):
    return not {"new", "abort"} & set(s[1:])


def K_is(*records):
    return lambda s, up: s[0] in records


def pasts(rules, up):
    """Every state K, A, B, C can be in while `up` stay up."""
    seen, todo = {UNDECIDED}, [UNDECIDED]
    while todo:
        s = todo.pop()
        for i, record in enumerate(s):
            me = ("db" if i else "K", record)
            for who, now, then, when in rules:
                if (who, now) == me and when(s, up):
                    t = s[:i] + (then,) + s[i + 1:]
                    if t not in seen:
                        seen.add(t)
                        todo.append(t)
    return seen


# who, its record, its next record, when
TWO_PHASE = [
    ("K", "ask", "commit", all_yes),
    ("K", "ask", "abort", always),
    ("db", "new", "yes", always),
    ("db", "new", "abort", always),
    ("db", "yes", "commit", K_is("commit")),
    ("db", "yes", "abort", K_is("abort")),
]


def may_decide(rules, known):
    """known: records of the survivors, {2: "yes"} for B."""
    fits = [s for s in pasts(rules, known)
            if all(s[i] == r for i, r in known.items())]
    assert fits, "no past leaves these records"
    may = {"commit", "abort"}
    for s in fits:
        if {"new", "abort"} & set(s):
            may.discard("commit")
        if "commit" in s:
            may.discard("abort")
    return may


def all_up_ready(s, up):
    return all(s[i] == "ready" for i in up)


# who, its record, its next record, when
THREE_PHASE = [
    ("K", "ask", "ready", all_yes),
    ("K", "ready", "commit", all_up_ready),
    ("K", "ask", "abort", always),
    ("db", "new", "yes", always),
    ("db", "new", "abort", always),
    ("db", "yes", "ready", K_is("ready", "commit")),
    ("db", "ready", "commit", K_is("commit")),
    ("db", "yes", "abort", K_is("abort")),
]


if __name__ == "__main__":
    for name, rules in (("2PC", TWO_PHASE), ("3PC", THREE_PHASE)):
        for known in ({2: "yes", 3: "yes"},
                      {1: "yes", 2: "yes", 3: "yes"},
                      {2: "ready", 3: "yes"},
                      {2: "ready", 3: "ready"},
                      {2: "new", 3: "yes"},
                      {2: "commit", 3: "yes"}):
            try:
                may = sorted(may_decide(rules, known)) or "neither"
            except AssertionError as e:
                may = e
            who = {"KABC"[i]: r for i, r in known.items()}
            print(name, who, "->", may)
