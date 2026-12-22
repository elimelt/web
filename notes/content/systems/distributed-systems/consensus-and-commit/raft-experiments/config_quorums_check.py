"""Independent reference for the RaftConfigQuorums figure.

For random triples of configurations (C0 committed; C1 appended by the leader
of term 1, which then goes offline; C2 appended by the leader of term 2, whose
log lacks C1) and each change method, enumerate with itertools every pair of
voter sets and report, for each pair of configurations that can be in force
at once, whether some quorum of one misses some quorum of the other, and
whether a run of the Raft election rules realizes it:

  parent/child: an appender in C0 outside the old quorum, a new quorum that
                received the new configuration, an old quorum that did not;
  siblings:     L1 in C0 and C1, L2 in C0 and C2, L2's term 2 voters V2 (a
                quorum of C0 with L2, without L1), C2 committed on a quorum My
                with L2, and L1's term 3 voters Mx (a quorum of C1 with L1)
                missing My, and, with the 2015 fix, missing V2 too.

    python3 config_quorums_check.py > config-quorums-fixture.json
"""
import itertools
import json
import random

N = 6


def subsets(s):
    s = sorted(s)
    for k in range(len(s) + 1):
        for c in itertools.combinations(s, k):
            yield frozenset(c)


def quorums(parts):
    every = set().union(*parts)
    return [q for q in subsets(every) if all(2 * len(q & p) > len(p) for p in parts)]


def disjoint(x, y):
    return any(not (a & b) for a in quorums(x) for b in quorums(y))


def two_leaders(old, new, c0):
    for qo in quorums(old):
        for qn in quorums(new):
            if qo & qn:
                continue
            if c0 - qo:
                return True
    return False


def overwrite(c0, x, y, fixed):
    q0, qx, qy = quorums([c0]), quorums(x), quorums(y)
    mx_members = set().union(*x)
    my_members = set().union(*y)
    for l1 in c0 & mx_members:
        for l2 in c0 & my_members:
            if l1 == l2:
                continue
            for mx in qx:
                if l1 not in mx or l2 in mx:
                    continue
                for v2 in q0:
                    if l2 not in v2 or l1 in v2 or (fixed and v2 & mx):
                        continue
                    for my in qy:
                        if l2 in my and not (my & mx):
                            return True
    return False


def analyze(c0, c1, c2, mode):
    out = []
    if mode == "joint":
        j1, j2 = [c0, c1], [c0, c2]
        for a, b, na, nb in [([c0], j1, "C0", "C0,1"), (j1, [c1], "C0,1", "C1"), ([c0], j2, "C0", "C0,2"), (j2, [c2], "C0,2", "C2")]:
            out.append([na, nb, disjoint(a, b), two_leaders(a, b, c0)])
        out.append(["C0,1", "C0,2", disjoint(j1, j2), overwrite(c0, j1, j2, False)])
    else:
        for a, nb in [(c1, "C1"), (c2, "C2")]:
            out.append(["C0", nb, disjoint([c0], [a]), two_leaders([c0], [a], c0)])
        out.append(["C1", "C2", disjoint([c1], [c2]), overwrite(c0, [c1], [c2], mode == "fixed")])
    return out


def mask(s):
    return sum(1 << i for i in s)


def main():
    rng = random.Random(2015)
    cases = [({0, 1, 2, 3}, {0, 1, 2, 3, 4}, {1, 2, 3})]
    while len(cases) < 240:
        c0 = {i for i in range(N) if rng.random() < 0.6}
        if not c0:
            continue
        def near(c):
            # half the time one server away from C0, otherwise anything
            if rng.random() < 0.5:
                s = set(c)
                s ^= {rng.randrange(N)}
                return s
            return {i for i in range(N) if rng.random() < 0.55}
        c1, c2 = near(c0), near(c0)
        if c1 and c2:
            cases.append((c0, c1, c2))
    out = []
    for c0, c1, c2 in cases:
        for mode in ["single", "fixed", "joint"]:
            out.append({"c0": mask(c0), "c1": mask(c1), "c2": mask(c2), "mode": mode, "pairs": analyze(c0, c1, c2, mode)})
    json.dump(out, open(1, "w"))


if __name__ == "__main__":
    main()
