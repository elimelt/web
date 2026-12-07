"""Exhaustive state-space search of three atomic commit protocols.

Explores every interleaving of message deliveries, crashes and timeouts for
a small number of participants and reports, for each protocol and failure
model, how many states are reachable, how many runs end with a live
participant undecided (blocked), and how many states contain two different
decisions (an agreement violation).

Protocols, written independently of the figure's TypeScript model:

  2pc    two-phase commit with the cooperative termination protocol
         (Bernstein, Hadzilacos and Goodman 1987, section 7.4).
  3pc    three-phase commit with the termination protocol TR1-TR4 and
         election of the smallest live participant (BHG section 7.5).
  paxos  Paxos Commit with 2F + 1 = 3 acceptors (Gray and Lamport 2006):
         one Paxos instance per participant, ballot 0 owned by the
         participant, a leader C co-located with acceptor A1 and a backup
         leader L2 co-located with acceptor A2.

Failure models:

  crash     up to --crashes hosts crash at any point. A timeout fires only
            when a process waited on has crashed and every message the
            crashed hosts sent to the waiting process has arrived: a perfect
            failure detector over channels with bounded delay, the model in
            which 3PC is non-blocking.
  detect    as crash, but a message may still be in flight when the
            timeout fires: accurate crash detection over channels with
            unbounded delay.
  suspect   no host crashes, but any timeout may fire at any time, as when
            a partition or a slow link makes a live process look crashed.

ACKs that only let a coordinator forget a transaction are omitted. Each
process times out at most --retries times, which bounds the search.

Run:  python3 modelcheck.py --n 2 --out results-n2.json
"""

from __future__ import annotations

import argparse
import json
import sys
import time

# A process's local state is a tuple of (key, value) pairs; values are
# hashable (ints, strings, frozensets, tuples). A global state is
# (locals, msgs, crashed) where msgs is a sorted tuple (a multiset).


def freeze(d: dict) -> tuple:
    return tuple(sorted(d.items()))


def thaw(t: tuple) -> dict:
    return dict(t)


class Protocol:
    """Subclasses define processes, hosts and their handlers."""

    procs: list[str]
    host: dict[str, str]
    acceptor_hosts: frozenset = frozenset()  # hosts whose crash removes an acceptor
    participants: list[str]

    def __init__(self, n: int, retries: int):
        self.n = n
        self.retries = retries

    # handlers return (new_local_dict, [(to, kind, payload), ...])
    def init(self, p: str) -> dict: ...
    def start(self) -> list[tuple[str, str, str, tuple]]: ...
    def on_msg(self, p: str, s: dict, src: str, kind: str, payload: tuple, ctx) -> tuple[dict, list]: ...
    def waiting_on(self, p: str, s: dict, ctx) -> frozenset | None: ...
    def on_timeout(self, p: str, s: dict, ctx) -> tuple[dict, list]: ...
    def decision(self, p: str, s: dict) -> str | None: ...

    def useless(self, dst: str, s: dict, kind: str, payload: tuple) -> bool:
        return False


class Ctx:
    """What a handler may know about the world: the crashed hosts, as a perfect failure detector reports them."""

    def __init__(self, proto: Protocol, crashed: frozenset, mode: str):
        self.proto = proto
        self.crashed = crashed
        self.mode = mode

    def up(self, p: str) -> bool:
        return self.proto.host[p] not in self.crashed


# ---------------------------------------------------------------------------


class TwoPC(Protocol):
    def __init__(self, n, retries):
        super().__init__(n, retries)
        self.participants = [f"P{i}" for i in range(1, n + 1)]
        self.procs = ["C"] + self.participants
        self.host = {p: p for p in self.procs}

    def init(self, p):
        if p == "C":
            return {"st": "wait", "votes": frozenset(), "to": 0}
        return {"st": "working", "to": 0}

    def start(self):
        return [("C", p, "PREPARE", ()) for p in self.participants]

    def on_msg(self, p, s, src, kind, payload, ctx):
        out = []
        if p == "C":
            if kind == "YES" and s["st"] == "wait":
                s["votes"] = s["votes"] | {src}
                if len(s["votes"]) == self.n:
                    s["st"] = "commit"
                    out = [("C", q, "COMMIT", ()) for q in self.participants]
            elif kind == "ASK" and s["st"] in ("commit", "abort"):
                out = [("C", src, s["st"].upper(), ())]
            return s, out
        if kind == "PREPARE" and s["st"] == "working":
            s["st"] = "uncertain"
            out = [(p, "C", "YES", ())]
        elif kind in ("COMMIT", "ABORT") and s["st"] in ("working", "uncertain"):
            s["st"] = kind.lower()
        elif kind == "ASK":
            if s["st"] == "working":
                s["st"] = "abort"
            if s["st"] in ("commit", "abort"):
                out = [(p, src, s["st"].upper(), ())]
        return s, out

    def waiting_on(self, p, s, ctx):
        if s["to"] >= self.retries:
            return None
        if p == "C":
            return frozenset(q for q in self.participants if q not in s["votes"]) if s["st"] == "wait" else None
        if s["st"] == "working":
            return frozenset(["C"])
        if s["st"] == "uncertain":
            # Blocked only if every reachable process is uncertain; a timeout re-asks.
            return frozenset(["C"])
        return None

    def on_timeout(self, p, s, ctx):
        s["to"] += 1
        if p == "C":
            s["st"] = "abort"
            return s, [("C", q, "ABORT", ()) for q in self.participants]
        if s["st"] == "working":
            s["st"] = "abort"
            return s, []
        return s, [(p, q, "ASK", ()) for q in self.procs if q != p]

    def decision(self, p, s):
        return s["st"] if s["st"] in ("commit", "abort") else None


# ---------------------------------------------------------------------------


class ThreePC(Protocol):
    """Participant states: working, uncertain, committable, commit, abort.
    'lead' is the participant this one waits on after the coordinator is
    suspected; 'term' marks a participant acting as termination coordinator,
    with the states it has collected ('got') or the PRE-COMMIT acks it awaits."""

    def __init__(self, n, retries):
        super().__init__(n, retries)
        self.participants = [f"P{i}" for i in range(1, n + 1)]
        self.procs = ["C"] + self.participants
        self.host = {p: p for p in self.procs}

    def init(self, p):
        if p == "C":
            return {"st": "wait", "votes": frozenset(), "acks": frozenset(), "to": 0}
        return {"st": "working", "to": 0, "sus": frozenset(), "wait": "C", "term": None}

    def start(self):
        return [("C", p, "PREPARE", ()) for p in self.participants]

    def live(self, p, s):
        return [q for q in self.participants if q not in s["sus"]]

    def tr_rules(self, p, s, got: dict):
        states = set(got.values())
        if "abort" in states:
            d = "abort"
        elif "commit" in states:
            d = "commit"
        elif "committable" not in states:
            d = "abort"
        else:
            unc = frozenset(q for q, v in got.items() if v == "uncertain" and q != p)
            s["st"] = "committable"
            if not unc:
                s["st"], s["term"] = "commit", None
                return s, [(p, q, "COMMIT", ()) for q in self.participants if q != p]
            s["term"] = ("pre", unc, frozenset())
            return s, [(p, q, "PRE-COMMIT", ()) for q in sorted(unc)]
        s["st"], s["term"] = d, None
        return s, [(p, q, d.upper(), ()) for q in self.participants if q != p]

    def on_msg(self, p, s, src, kind, payload, ctx):
        if p == "C":
            out = []
            if kind == "YES" and s["st"] == "wait":
                s["votes"] = s["votes"] | {src}
                if len(s["votes"]) == self.n:
                    s["st"] = "pre"
                    out = [("C", q, "PRE-COMMIT", ()) for q in self.participants]
            elif kind == "ACK" and s["st"] == "pre":
                s["acks"] = s["acks"] | {src}
                if len(s["acks"]) == self.n:
                    s["st"] = "commit"
                    out = [("C", q, "COMMIT", ()) for q in self.participants]
            return s, out
        decided = s["st"] in ("commit", "abort")
        term = s["term"]
        if term and kind == "STATE" and term[0] == "collect":
            got = dict(term[1])
            got[src] = payload[0]
            s["term"] = ("collect", freeze(got))
            if len(got) == len(self.live(p, s)):
                return self.tr_rules(p, s, got)
            return s, []
        if term and kind == "ACK" and term[0] == "pre":
            acks = term[2] | {src}
            s["term"] = ("pre", term[1], acks)
            if term[1] <= acks:
                s["st"], s["term"] = "commit", None
                return s, [(p, q, "COMMIT", ()) for q in self.participants if q != p]
            return s, []
        if kind == "PREPARE" and s["st"] == "working":
            s["st"] = "uncertain"
            return s, [(p, "C", "YES", ())]
        if kind == "PRE-COMMIT" and not decided:
            s["st"], s["wait"] = "committable", src
            return s, [(p, src, "ACK", ())]
        if kind in ("COMMIT", "ABORT") and not decided:
            s["st"], s["term"] = kind.lower(), None
            if term:  # we were running termination: pass the decision on
                return s, [(p, q, kind, ()) for q in self.participants if q not in (p, src)]
            return s, []
        if kind == "STATE" and decided:
            return s, [(p, src, s["st"].upper(), ())]
        if kind == "ELECT":
            # Elected by another participant: answer with the decision, or run termination.
            if decided:
                return s, [(p, src, s["st"].upper(), ())]
            if s["st"] == "working":
                s["st"] = "abort"
                return s, [(p, src, "ABORT", ())]
            if not term:
                if ctx.mode in ("crash", "detect"):
                    s["sus"] = frozenset(["C"]) | frozenset(q for q in self.participants if not ctx.up(q))
                else:
                    s["sus"] = s["sus"] | {"C"}
                return self.begin_term(p, s)
            return s, []
        if kind == "STATE?":
            if s["st"] == "working":
                s["st"] = "abort"
            if s["st"] not in ("commit", "abort"):
                s["wait"], s["term"] = src, None
            return s, [(p, src, "STATE", (s["st"],))]
        return s, []

    def waiting_on(self, p, s, ctx):
        if s["to"] >= self.retries:
            return None
        if p == "C":
            if s["st"] == "wait":
                return frozenset(q for q in self.participants if q not in s["votes"])
            if s["st"] == "pre":
                return frozenset(q for q in self.participants if q not in s["acks"])
            return None
        if s["st"] in ("commit", "abort"):
            return None
        if s["term"]:
            kind = s["term"][0]
            if kind == "collect":
                got = dict(s["term"][1])
                return frozenset(q for q in self.live(p, s) if q not in got)
            return frozenset(s["term"][1] - s["term"][2])
        return frozenset([s["wait"]])

    def on_timeout(self, p, s, ctx):
        s["to"] += 1
        if p == "C":
            if s["st"] == "wait":
                s["st"] = "abort"
                return s, [("C", q, "ABORT", ()) for q in self.participants]
            s["st"] = "commit"
            return s, [("C", q, "COMMIT", ()) for q in self.participants]
        if s["st"] == "working":
            s["st"] = "abort"
            return s, []
        term = s["term"]
        if term:
            silent = self.waiting_on(p, {**s, "to": 0}, ctx)
            if ctx.mode in ("crash", "detect"):
                silent = frozenset(q for q in silent if not ctx.up(q))
            s["sus"] = s["sus"] | silent
            if term[0] == "collect":
                return self.tr_rules(p, s, dict(term[1]))
            s["st"], s["term"] = "commit", None
            return s, [(p, q, "COMMIT", ()) for q in self.participants if q != p]
        s["sus"] = s["sus"] | {s["wait"], "C"}
        if ctx.mode in ("crash", "detect"):
            # A perfect failure detector: suspect exactly the crashed participants.
            s["sus"] = frozenset(["C"]) | frozenset(q for q in self.participants if not ctx.up(q))
        lead = self.live(p, s)[0]
        if lead == p:
            return self.begin_term(p, s)
        s["wait"] = lead
        return s, [(p, lead, "ELECT", ())]

    def begin_term(self, p, s):
        s["term"] = ("collect", freeze({p: s["st"]}))
        others = [q for q in self.live(p, s) if q != p]
        if not others:
            return self.tr_rules(p, s, {p: s["st"]})
        return s, [(p, q, "STATE?", ()) for q in others]

    def decision(self, p, s):
        return s["st"] if s["st"] in ("commit", "abort") else None


# ---------------------------------------------------------------------------


class PaxosCommit(Protocol):
    def __init__(self, n, retries):
        super().__init__(n, retries)
        self.participants = [f"P{i}" for i in range(1, n + 1)]
        self.acceptors = ["A1", "A2", "A3"]
        self.procs = ["C", "L2"] + self.participants + self.acceptors
        self.host = {"C": "C", "A1": "C", "L2": "A2", "A2": "A2", "A3": "A3", **{p: p for p in self.participants}}
        self.majority = 2
        self.acceptor_hosts = frozenset(["C", "A2", "A3"])

    def init(self, p):
        if p in ("C", "L2"):
            return {"bal": 0 if p == "C" else -1, "p1": (), "v2b": (), "chosen": (), "dec": None, "to": 0}
        if p.startswith("A"):
            return {"acc": ()}  # per instance: (inst, maxbal, accbal, accval)
        return {"st": "working", "to": 0}

    def start(self):
        return [("C", p, "PREPARE", ()) for p in self.participants]

    @staticmethod
    def owner(b):
        return "C" if b == 0 or b % 2 == 1 else "L2"

    def acc_get(self, s, inst):
        for row in s["acc"]:
            if row[0] == inst:
                return row
        return (inst, 0, -1, None)

    def acc_set(self, s, row):
        s["acc"] = tuple(sorted([r for r in s["acc"] if r[0] != row[0]] + [row]))

    def leader_decide(self, p, s):
        chosen = dict(s["chosen"])
        if s["dec"]:
            return s, []
        if "Aborted" in chosen.values():
            s["dec"] = "abort"
        elif all(chosen.get(q) == "Prepared" for q in self.participants):
            s["dec"] = "commit"
        else:
            return s, []
        return s, [(p, q, s["dec"].upper(), ()) for q in self.participants]

    def new_ballot(self, p, s):
        if s["bal"] <= 0:
            s["bal"] = 1 if p == "C" else 2
        else:
            s["bal"] += 2
        s["p1"] = ()
        todo = tuple(q for q in self.participants if q not in dict(s["chosen"]))
        return s, [(p, a, "1a", (s["bal"], todo)) for a in self.acceptors]

    def on_msg(self, p, s, src, kind, payload, ctx):
        if p.startswith("A"):
            if kind == "2a":
                inst, b, v = payload
                row = self.acc_get(s, inst)
                if b >= row[1]:
                    self.acc_set(s, (inst, b, b, v))
                    return s, [(p, self.owner(b), "2b", (inst, b, v, p))]
            elif kind == "1a":
                b, todo = payload
                report = []
                ok = True
                for inst in todo:
                    row = self.acc_get(s, inst)
                    if b > row[1]:
                        row = (inst, b, row[2], row[3])
                        self.acc_set(s, row)
                    ok = ok and row[1] == b
                    report.append((inst, row[2], row[3]))
                if ok:
                    return s, [(p, src, "1b", (b, p, tuple(report)))]
            return s, []
        if p in ("C", "L2"):
            if kind == "2b":
                inst, b, v, a = payload
                v2b = set(s["v2b"]) | {(inst, b, v, a)}
                s["v2b"] = tuple(sorted(v2b, key=str))
                chosen = dict(s["chosen"])
                if inst not in chosen and sum(1 for x in v2b if x[:3] == (inst, b, v)) >= self.majority:
                    chosen[inst] = v
                    s["chosen"] = freeze(chosen)
                    return self.leader_decide(p, s)
            elif kind == "1b":
                b, a, report = payload
                if b != s["bal"] or s["p1"] == "sent":
                    return s, []
                p1 = dict(s["p1"])
                p1[a] = report
                if len(p1) < self.majority:
                    s["p1"] = freeze(p1)
                    return s, []
                s["p1"] = "sent"
                out = []
                for inst, _, _ in report:
                    best = None
                    for rep in p1.values():
                        for i2, ab, av in rep:
                            if i2 == inst and av is not None and (best is None or ab > best[0]):
                                best = (ab, av)
                    v = best[1] if best else "Aborted"
                    out += [(p, acc, "2a", (inst, b, v)) for acc in self.acceptors]
                return s, out
            elif kind == "HELP":
                if s["dec"]:
                    return s, [(p, src, s["dec"].upper(), ())]
                if p == "L2" and s["bal"] < 0:
                    return self.new_ballot(p, s)
            return s, []
        if kind == "PREPARE" and s["st"] == "working":
            s["st"] = "prepared"
            return s, [(p, a, "2a", (p, 0, "Prepared")) for a in self.acceptors[: self.majority]]
        if kind in ("COMMIT", "ABORT") and s["st"] in ("working", "prepared"):
            s["st"] = kind.lower()
        return s, []

    def waiting_on(self, p, s, ctx):
        if p.startswith("A") or s["to"] >= self.retries:
            return None
        if p in ("C", "L2"):
            if s["dec"] or s["bal"] < 0:
                return None
            # A leader waits on the acceptors and on every RM whose instance
            # is not yet chosen; on timeout it starts a higher ballot, which
            # proposes Aborted for instances that are still free.
            chosen = dict(s["chosen"])
            return frozenset(self.acceptors) | frozenset(r for r in self.participants if r not in chosen)
        if s["st"] == "working":
            return frozenset(["C"])
        if s["st"] == "prepared":
            return frozenset(["C", "L2"])
        return None

    def on_timeout(self, p, s, ctx):
        s["to"] += 1
        if p in ("C", "L2"):
            return self.new_ballot(p, s)
        if s["st"] == "working":
            s["st"] = "abort"
            return s, [(p, a, "2a", (p, 0, "Aborted")) for a in self.acceptors[: self.majority]]
        return s, [(p, "C", "HELP", ()), (p, "L2", "HELP", ())]

    def useless(self, dst, s, kind, payload) -> bool:
        """Messages whose delivery is, and will stay, a no-op. Ballots and
        promises only grow, so these can be dropped from the state."""
        if dst.startswith("A"):
            if kind == "2a":
                return payload[1] < self.acc_get(s, payload[0])[1]
            if kind == "1a":
                return all(payload[0] < self.acc_get(s, i)[1] for i in payload[1])
            return False
        if dst in ("C", "L2"):
            if kind == "2b":
                return bool(s["dec"]) or payload[0] in dict(s["chosen"])
            if kind == "1b":
                return payload[0] < s["bal"] or (payload[0] == s["bal"] and s["p1"] == "sent") or bool(s["dec"])
            return False
        if kind in ("COMMIT", "ABORT"):
            return s["st"] in ("commit", "abort")
        if kind == "PREPARE":
            return s["st"] != "working"
        return False

    def decision(self, p, s):
        if p in ("C", "L2"):
            return s["dec"]
        if p.startswith("A"):
            return None
        return s["st"] if s["st"] in ("commit", "abort") else None


PROTOCOLS = {"2pc": TwoPC, "3pc": ThreePC, "paxos": PaxosCommit}


# ---------------------------------------------------------------------------


def explore(proto: Protocol, mode: str, crashes: int, limit: int):
    procs = proto.procs
    idx = {p: i for i, p in enumerate(procs)}
    hosts = sorted(set(proto.host.values()))
    locals0 = tuple(freeze(proto.init(p)) for p in procs)
    msgs0 = tuple(sorted(proto.start()))
    start = (locals0, msgs0, frozenset())
    # Visited states are kept as 64-bit hashes to bound memory, and the
    # search is depth-first, so the frontier stays small.
    seen = {hash(start)}
    queue = [start]
    stats = {"states": 0, "terminal": 0, "blocked_terminal": 0, "violations": 0, "commit_terminal": 0, "abort_terminal": 0,
             "blocked_terminal_le_F_acceptors_down": 0, "blocked_terminal_retries_exhausted": 0}
    example = {}
    truncated = False

    def decisions(state):
        locs, _, crashed = state
        return {p: proto.decision(p, thaw(locs[idx[p]])) for p in procs}

    while queue:
        state = queue.pop()
        stats["states"] += 1
        if stats["states"] % 1_000_000 == 0:
            print(f"  ... {stats['states']:,} states", file=sys.stderr, flush=True)
        if stats["states"] > limit:
            truncated = True
            break
        locs, msgs, crashed = state
        ctx = Ctx(proto, crashed, mode)
        ds = {p: d for p, d in decisions(state).items() if d}
        if len(set(ds.values())) > 1:
            stats["violations"] += 1
            example.setdefault("violation", ds)
            continue  # a violating state needs no successors
        succ = []

        def emit(new_locs, new_msgs, new_crashed):
            # A message to a crashed host, or one whose delivery is and will
            # stay a no-op, can never change anything: drop it.
            kept = [m for m in new_msgs
                    if proto.host[m[1]] not in new_crashed and not proto.useless(m[1], thaw(new_locs[idx[m[1]]]), m[2], m[3])]
            succ.append((new_locs, tuple(sorted(kept)), new_crashed))

        # Deliver a message (each distinct message once).
        done = set()
        for i, m in enumerate(msgs):
            if m in done:
                continue
            done.add(m)
            src, dst, kind, payload = m
            rest = list(msgs[:i] + msgs[i + 1:])
            if proto.host[dst] in crashed:
                emit(locs, rest, crashed)  # lost
                continue
            s, out = proto.on_msg(dst, thaw(locs[idx[dst]]), src, kind, payload, ctx)
            nl = list(locs)
            nl[idx[dst]] = freeze(s)
            emit(tuple(nl), rest + [o for o in out if proto.host[o[0]] not in crashed], crashed)
        # Timeouts.
        for p in procs:
            if proto.host[p] in crashed:
                continue
            w = proto.waiting_on(p, thaw(locs[idx[p]]), ctx)
            if not w:
                continue
            if mode == "detect" and not any(proto.host[q] in crashed for q in w):
                continue
            if mode == "crash":
                # Synchronous channels: the timeout fires only once a process
                # waited on has crashed and everything crashed hosts sent to p
                # has arrived.
                if not any(proto.host[q] in crashed for q in w):
                    continue
                if any(m[1] == p and proto.host[m[0]] in crashed for m in msgs):
                    continue
            s, out = proto.on_timeout(p, thaw(locs[idx[p]]), ctx)
            nl = list(locs)
            nl[idx[p]] = freeze(s)
            emit(tuple(nl), list(msgs) + out, crashed)
        quiescent = not succ
        # Crashes.
        if mode in ("crash", "detect") and len(crashed) < crashes:
            for h in hosts:
                if h not in crashed:
                    emit(locs, list(msgs), crashed | {h})
        if quiescent:
            stats["terminal"] += 1
            live_parts = [p for p in proto.participants if proto.host[p] not in crashed]
            undecided = [p for p in live_parts if not ds.get(p)]
            if undecided:
                stats["blocked_terminal"] += 1
                if len(crashed & proto.acceptor_hosts) <= 1:
                    stats["blocked_terminal_le_F_acceptors_down"] += 1
                # Blocked only because some undecided process used up its
                # --retries timeouts: an artefact of bounding the search.
                if any(thaw(locs[idx[p]]).get("to", 0) >= proto.retries for p in undecided):
                    stats["blocked_terminal_retries_exhausted"] += 1
                example.setdefault("blocked", {"crashed": sorted(crashed), "undecided": undecided, "decided": ds})
            elif "commit" in ds.values():
                stats["commit_terminal"] += 1
            else:
                stats["abort_terminal"] += 1
        for t in succ:
            h = hash(t)
            if h not in seen:
                seen.add(h)
                queue.append(t)
    stats["truncated"] = truncated
    return stats, example


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=2)
    ap.add_argument("--retries", type=int, default=3)
    ap.add_argument("--limit", type=int, default=20_000_000)
    ap.add_argument("--protocols", default="2pc,3pc,paxos")
    ap.add_argument("--modes", default="crash:1,crash:2,suspect:0")
    ap.add_argument("--out", default=None)
    args = ap.parse_args()
    rows = []
    for name in args.protocols.split(","):
        for spec in args.modes.split(","):
            mode, k = spec.split(":")
            proto = PROTOCOLS[name](args.n, args.retries)
            t = time.time()
            stats, example = explore(proto, mode, int(k), args.limit)
            row = {"protocol": name, "n": args.n, "mode": mode, "crashes": int(k), "retries": args.retries,
                   **stats, "seconds": round(time.time() - t, 1), "example": example}
            rows.append(row)
            print(json.dumps({k2: v for k2, v in row.items() if k2 != "example"}), flush=True)
    if args.out:
        with open(args.out, "w") as f:
            json.dump({"python": sys.version.split()[0], "rows": rows}, f, indent=1, default=str)


if __name__ == "__main__":
    main()
