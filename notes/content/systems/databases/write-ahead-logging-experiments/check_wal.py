"""Crashes wal.py everywhere, and writes the reference for the figure on the page.

  python3 check_wal.py > check_wal.json

The program is the page's: Ana takes 2 and commits, Ben takes 3 and commits. Either page may be
written back after any step and the power may fail after any step: 1 + 4 + ... + 4^6 = 5,461 ways.
"Right" is worked out without the store: the sum of the committed changes among the flushed records,
and every sale that was told "done" must be among them.
"""
import hashlib
import json
from copy import deepcopy
from itertools import product

import wal

STEPS = [("Ana", "stock", -2), ("Ana", "sold", 2), ("Ana",), ("Ben", "stock", -3), ("Ben", "sold", 3), ("Ben",)]
START = {"stock": 10, "sold": 0}
PAGES = list(START)


class PowerFails(Exception):
    pass


class Broken(wal.Store):
    """The same store with any of its three rules switched off."""

    log_first = commit_flushes = compares = True

    def write_back(self, page):
        if self.log_first:
            return super().write_back(page)
        self.disk[page] = deepcopy(self.pages[page])

    def commit(self, tx):
        if self.commit_flushes:
            return super().commit(tx)
        self.tail.append(wal.Record(len(self.log) + len(self.tail) + 1, tx))
        return "done"

    def recover(self):
        if not self.compares:
            for p in self.pages.values():
                p.lsn = 0
        super().recover()


def fresh():
    return {p: wal.Page(n) for p, n in START.items()}


def schedules():
    for crash in range(len(STEPS) + 1):
        for writes in product(range(4), repeat=crash):  # bit 0: stock, bit 1: sold
            yield writes


def run(writes, rules=(True, True, True)):
    """Runs up to the crash. Returns what survives, and who was told "done"."""
    s = Broken(fresh(), [])
    s.log_first, s.commit_flushes, s.compares = rules
    told = []
    for step, w in zip(STEPS, writes):
        if len(step) == 1:
            s.commit(step[0]) == "done" and told.append(step[0])
        else:
            s.change(*step)
        for i, p in enumerate(PAGES):
            if w >> i & 1:
                s.write_back(p)
    return s.disk, s.log, told


def right(log, told, pages):
    kept = {r.tx for r in log if not r.page}
    want = dict(START)
    for step in STEPS:
        if len(step) == 3 and step[0] in kept:
            want[step[1]] += step[2]
    return set(told) <= kept and {p: pages[p].n for p in PAGES} == want


def every_crash():
    """Each rule on and off: how many of the ways end wrong, and a digest of every outcome."""
    out = {}
    for rules in product((True, False), repeat=3):
        bad, h, ways = 0, hashlib.sha256(), 0
        for writes in schedules():
            disk, log, told = run(writes, rules)
            survived = len(log)
            s = Broken(disk, log)
            s.compares = rules[2]
            s.recover()
            ok = right(log, told, s.pages)
            ways += 1
            bad += not ok
            h.update(f"{''.join(map(str, writes))} {survived} {disk['stock'].n}@{disk['stock'].lsn} {disk['sold'].n}@{disk['sold'].lsn} "
                     f"{s.pages['stock'].n} {s.pages['sold'].n} {int(ok)}\n".encode())
        out["".join("01"[r] for r in rules)] = {"ways": ways, "wrong": bad, "digest": h.hexdigest()}
    return out


class Interrupted(wal.Store):
    """Recovery that loses power after `left` undo steps, having written the pages in `writes` first."""

    left = 0
    logs_undo = True

    def change(self, tx, page, delta, undoes=0):
        if self.left == 0:
            raise PowerFails
        self.left -= 1
        if self.logs_undo:
            super().change(tx, page, delta, undoes)
        else:
            self.pages[page].n += delta


def crash_in_recovery(rounds=2):
    """Recovery interrupted twice at every point with every choice of page writes, then left alone."""
    tried = wrong = longest = 0
    states = {}
    for writes in schedules():
        disk, log, told = run(writes)
        states[repr((disk, log, told))] = (disk, log, told)
    for _ in range(rounds):
        more = {}
        for disk, log, told in states.values():
            for left in range(3):
                for w in range(4):
                    s = Interrupted(deepcopy(disk), list(log))
                    s.left = left
                    try:
                        s.recover()
                    except PowerFails:
                        pass
                    for i, p in enumerate(PAGES):
                        if w >> i & 1:
                            s.write_back(p)
                    more[repr((s.disk, s.log, told))] = (s.disk, s.log, told)
        states |= more
    for disk, log, told in states.values():
        s = wal.Store(deepcopy(disk), list(log))
        s.recover()
        tried += 1
        wrong += not right(log, told, s.pages)
        longest = max(longest, len(s.log))
    return {"states": tried, "wrong": wrong, "longestLog": longest}


def undo_again(logged, times=4):
    """Ben's change is on disk and he never committed. Each recovery undoes it, the page is written, the power fails."""
    disk, log, _ = run((0, 0, 0, 1))
    seen = [disk["stock"].n]
    for _ in range(times):
        s = Interrupted(disk, log)
        s.left, s.logs_undo = 9, logged
        s.recover()
        s.write_back("stock")
        seen.append(disk["stock"].n)
    return seen


def redo_without_losers():
    """Ben changes the stock, then Ana does and commits; no page is written. Redo that leaves Ben's record out,
    against wal.py on the same log. Right is 8."""
    out = {}
    for skip in (False, True):
        s = wal.Store(fresh(), [])
        for step in (("Ben", "stock", -3), ("Ana", "stock", -2), ("Ana", "sold", 2)):
            s.change(*step)
        s.commit("Ana")
        after = wal.Store(s.disk, s.log)
        if skip:  # the redo pass on the committed records alone; recover() then finds every page up to date
            for r in s.log:
                if r.page and r.tx == "Ana":
                    after.pages[r.page].n += r.delta
                    after.pages[r.page].lsn = r.lsn
        after.recover()
        out["losersLeftOut" if skip else "allRepeated"] = after.pages["stock"].n
    return out


if __name__ == "__main__":
    print(json.dumps({"rules": every_crash(), "crashInRecovery": crash_in_recovery(),
                      "redoWithoutLosers": redo_without_losers(), "undoAgain": {"logged": undo_again(True), "notLogged": undo_again(False)}}, indent=1))
