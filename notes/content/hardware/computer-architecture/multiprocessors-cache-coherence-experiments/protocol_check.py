"""Does a store have to wait for the invalidation acks? Every interleaving, checked.

A small directory protocol (MSI, one line per variable) is explored
exhaustively, with and without the wait, and the results of each program are
compared with those of one memory that serves one access at a time.

What the model has: cores that run one access at a time and in order, a
directory that handles one request per line at a time, a network that delivers
messages in any order. What it leaves out: evictions, E, store buffers.

    python3 protocol_check.py            # a few minutes; writes protocol-check.json
    python3 protocol_check.py --quick    # only the two-variable programs
"""
import json
import sys
from itertools import product
from pathlib import Path

W = lambda var, value: ("W", var, value)
R = lambda reg, var: ("R", reg, var)

TWO_VARIABLES = {
    "message passing": [[W("data", 1), W("flag", 1)], [R("f", "flag"), R("d", "data")]],
    "store buffering": [[W("x", 1), R("a", "y")], [W("y", 1), R("b", "x")]],
    "load buffering": [[R("a", "x"), W("y", 1)], [R("b", "y"), W("x", 1)]],
}


def put(t, i, v):
    return t[:i] + (v,) + t[i + 1:]


def explore(threads, wait_for_acks, everyone_has_copies, stale_directory=False):
    """All final register values, plus how each was first reached."""
    n = len(threads)
    names = sorted({op[1] if op[0] == "W" else op[2] for t in threads for op in t})
    line = {name: i for i, name in enumerate(names)}
    copy = ("S", 0) if everyone_has_copies else ("I", None)
    holders = tuple(range(n)) if everyone_has_copies else ()
    # core: (next access, None | "load" | (reply seen, acks needed, acks seen))
    start = (
        tuple((0, None) for _ in range(n)),
        tuple(tuple(copy for _ in names) for _ in range(n)),
        tuple(("S", holders, 0) for _ in names),  # directory: state, who, value
        (),  # messages in flight
        (),  # registers
    )
    came_from = {start: None}
    todo, results, one_writer = [start], {}, True

    while todo:
        state = todo.pop()
        cores, cache, dirs, net, regs = state
        after = []

        def go(what, cores=cores, cache=cache, dirs=dirs, net=net, regs=regs):
            after.append((what, (cores, cache, dirs, tuple(sorted(net, key=repr)), tuple(sorted(regs)))))

        for l in range(len(names)):
            states = [cache[c][l][0] for c in range(n)]
            if "M" in states and sum(s != "I" for s in states) > 1:
                one_writer = False

        for c in range(n):
            at, busy = cores[c]
            if busy is not None or at == len(threads[c]):
                continue
            op = threads[c][at]
            l = line[op[2] if op[0] == "R" else op[1]]
            have, value = cache[c][l]
            if op[0] == "R" and have != "I":
                go(f"core {c} reads {names[l]} = {value} from its own copy", cores=put(cores, c, (at + 1, None)), regs=regs + ((op[1], value),))
            elif op[0] == "R":
                go(f"core {c} asks to read {names[l]}", cores=put(cores, c, (at, "load")), net=net + (("GetS", c, l),))
            elif have == "M":
                go(f"core {c} writes {names[l]}", cores=put(cores, c, (at + 1, None)), cache=put(cache, c, put(cache[c], l, ("M", op[2]))))
            else:
                go(f"core {c} asks to write {names[l]}", cores=put(cores, c, (at, (False, 0, 0))), net=net + (("GetM", c, l),))

        for i, msg in enumerate(net):
            rest, kind = net[:i] + net[i + 1:], msg[0]
            if kind in ("GetS", "GetM"):
                _, c, l = msg
                st, who, value = dirs[l]
                if st == "busy":
                    continue
                if kind == "GetS" and st == "M":
                    go(f"directory forwards the read of {names[l]}", dirs=put(dirs, l, ("busy", (who, c), None)), net=rest + (("FwdS", who, l, c),))
                elif kind == "GetS":
                    reply = 0 if stale_directory else value
                    go(f"directory sends {names[l]}", dirs=put(dirs, l, ("busy", tuple(sorted({*who, c})), value)), net=rest + (("Data", c, l, reply),))
                elif st == "M":
                    go(f"directory forwards the write of {names[l]}", dirs=put(dirs, l, ("busy", c, value)), net=rest + (("FwdM", who, l, c),))
                else:
                    others = [x for x in who if x != c]
                    invs = tuple(("Inv", x, l, c) for x in others)
                    go(f"directory lets core {c} write {names[l]}", dirs=put(dirs, l, ("busy", c, value)), net=rest + (("Go", c, l, len(others)),) + invs)
            elif kind == "FwdS":
                _, owner, l, c = msg
                value = cache[owner][l][1]
                go(f"core {owner} hands {names[l]} to core {c}", cache=put(cache, owner, put(cache[owner], l, ("S", value))), net=rest + (("Data", c, l, value),))
            elif kind == "FwdM":
                _, owner, l, c = msg
                go(f"core {owner} gives {names[l]} up to core {c}", cache=put(cache, owner, put(cache[owner], l, ("I", None))), net=rest + (("Go", c, l, 0),))
            elif kind == "Inv":
                _, x, l, c = msg
                # Without the wait, an old Inv can land on a line this core has since come to own.
                kept = cache if cache[x][l][0] == "M" else put(cache, x, put(cache[x], l, ("I", None)))
                go(f"core {x} drops its copy of {names[l]}", cache=kept, net=rest + ((("Ack", c, l),) if wait_for_acks else ()))
            elif kind == "Data":
                _, c, l, value = msg
                at, _busy = cores[c]
                go(f"core {c} reads {names[l]} = {value}", cores=put(cores, c, (at + 1, None)), cache=put(cache, c, put(cache[c], l, ("S", value))),
                   regs=regs + ((threads[c][at][1], value),), net=rest + (("Done", c, l, value),))
            elif kind in ("Go", "Ack"):
                c, l = msg[1], msg[2]
                at, (reply, need, got) = cores[c]
                if kind == "Go":
                    reply, need = True, msg[3]
                else:
                    got += 1
                if reply and (got == need or not wait_for_acks):
                    value = threads[c][at][2]
                    go(f"core {c} writes {names[l]}", cores=put(cores, c, (at + 1, None)), cache=put(cache, c, put(cache[c], l, ("M", value))), net=rest + (("Done", c, l, None),))
                else:
                    go(f"core {c} counts a reply for {names[l]}", cores=put(cores, c, (at, (reply, need, got))), net=rest)
            elif kind == "Done":
                _, c, l, value = msg
                _st, who, old = dirs[l]
                new = ("M", c, old) if value is None else ("S", tuple(sorted(who)), value)
                go(f"directory frees {names[l]}", dirs=put(dirs, l, new), net=rest)

        if not after:
            assert all(at == len(t) and busy is None for (at, busy), t in zip(cores, threads)), "stuck"
            results.setdefault(regs, state)
        for what, nxt in after:
            if nxt not in came_from:
                came_from[nxt] = (state, what)
                todo.append(nxt)

    def path(regs):
        steps, s = [], results[regs]
        while came_from[s]:
            s, what = came_from[s]
            steps.append(what)
        return steps[::-1]

    return set(results), one_writer, len(came_from), path


def one_memory(threads):
    """Every result of one memory that takes one access at a time, in program order."""
    seen, results, todo = set(), set(), [(tuple(0 for _ in threads), (), ())]
    while todo:
        s = todo.pop()
        if s in seen:
            continue
        seen.add(s)
        at, mem, regs = s
        if all(a == len(t) for a, t in zip(at, threads)):
            results.add(regs)
        for t, program in enumerate(threads):
            if at[t] < len(program):
                op, nxt = program[at[t]], put(at, t, at[t] + 1)
                if op[0] == "W":
                    todo.append((nxt, tuple(sorted({**dict(mem), op[1]: op[2]}.items())), regs))
                else:
                    todo.append((nxt, mem, tuple(sorted(regs + ((op[1], dict(mem).get(op[2], 0)),)))))
    return results


SHAPES = [(1, 1), (2, 1), (2, 2), (3, 1), (3, 2), (3, 3), (1, 1, 1), (2, 1, 1), (2, 2, 1), (2, 2, 2)]


def one_variable_programs():
    """Every mix of loads and stores in those shapes, each store with its own value, and two writers with two readers."""
    for shape in SHAPES:
        for kinds in product("RW", repeat=sum(shape)):
            i, threads = 0, []
            for n in shape:
                thread = []
                for _ in range(n):
                    thread.append(W("x", i + 1) if kinds[i] == "W" else R(f"r{i}", "x"))
                    i += 1
                threads.append(thread)
            yield threads
    yield [[W("x", 1)], [W("x", 2)], [R("a", "x"), R("b", "x")], [R("c", "x"), R("d", "x")]]


def main():
    out = {"two variables": {}, "one variable": {}}
    for name, program in TWO_VARIABLES.items():
        allowed = one_memory(program)
        for wait in (True, False):
            for copies in (False, True):
                results, single, states, path = explore(program, wait, copies)
                extra = sorted(results - allowed)
                key = f"{name}, {'waits' if wait else 'does not wait'}, {'copies in both' if copies else 'empty caches'}"
                out["two variables"][key] = {"states": states, "one writer at a time": single, "results one memory can't give": extra, "how": path(extra[0]) if extra else []}
                print(key, "|", extra, flush=True)
    if "--quick" in sys.argv:
        return
    for mode, wait, broken in (("waits", True, False), ("does not wait", False, False), ("waits, stale directory", True, True)):
        programs = wrong = 0
        single = True
        for program in one_variable_programs():
            allowed, bad = one_memory(program), False
            for copies in (False, True):
                results, ok, _states, _path = explore(program, wait, copies, broken)
                single &= ok
                bad |= not results <= allowed
            programs += 1
            wrong += bad
        out["one variable"][mode] = {"programs": programs, "programs with results one memory can't give": wrong, "one writer at a time": single}
        print(mode, out["one variable"][mode], flush=True)
    Path(__file__).with_name("protocol-check.json").write_text(json.dumps(out, indent=1) + "\n")


if __name__ == "__main__":
    main()
