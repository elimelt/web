"""Crashes wal.py everywhere, and writes the reference for the figure on the page.

  python3 check_wal.py > check_wal.json

The program is the page's: Noor takes 2 and commits, Leo takes 3 and commits. Either page may be
written back after any step and the power may fail after any step: 1 + 4 + ... + 4^6 = 5,461 ways.
"Right" is worked out without the store: the sum of the committed changes among the flushed records,
and every sale that was told "done" must be among them.
"""
import hashlib
import json
from copy import deepcopy
from itertools import product

import wal

STEPS = [("Noor", "stock", -2), ("Noor", "sold", 2), ("Noor",), ("Leo", "stock", -3), ("Leo", "sold", 3), ("Leo",)]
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
    """Recovery that loses power at change number `left` + 1 to a page, whether redo or undo makes it."""

    logs_undo = True

    def __init__(self, disk, log, left):
        super().__init__(disk, log)
        store = self

        class Page(wal.Page):
            def __setattr__(self, name, value):
                if name == "n" and hasattr(self, "n"):
                    if store.left == 0:
                        raise PowerFails
                    store.left -= 1
                object.__setattr__(self, name, value)

        self.left = left
        self.pages = {p: Page(x.n, x.lsn) for p, x in disk.items()}

    def write_back(self, page):
        self.flush()
        self.disk[page] = wal.Page(self.pages[page].n, self.pages[page].lsn)

    def change(self, tx, page, delta, undoes=0):
        if self.logs_undo:
            super().change(tx, page, delta, undoes)
        else:
            self.pages[page].n += delta


def crash_in_recovery(rounds=2):
    """Recovery interrupted twice at every change it makes, with every choice of page writes, then left alone."""
    tried = wrong = longest = redo = undo = 0
    states = {}
    for writes in schedules():
        disk, log, told = run(writes)
        states[repr((disk, log, told))] = (disk, log, told)
    for _ in range(rounds):
        more = {}
        for disk, log, told in states.values():
            for left in range(12):  # more than recovery ever makes
                for w in range(4):
                    s = Interrupted(deepcopy(disk), list(log), left)
                    try:
                        s.recover()
                        assert left < 11 or s.left, "range is too short"
                    except PowerFails:
                        # Undo has logged something by then, redo hasn't.
                        redo, undo = redo + (not s.tail), undo + bool(s.tail)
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
    return {"cutInRedo": redo, "cutInUndo": undo, "states": tried, "wrong": wrong, "longestLog": longest}


def between_flush_and_answer():
    """The power fails when Leo's commit is on disk and he hasn't been told. No page was ever written."""
    s = wal.Store(fresh(), [])
    for step in STEPS[:5]:
        s.commit(*step) if len(step) == 1 else s.change(*step)
    s.append("Leo")
    s.flush()
    after = wal.Store(s.disk, s.log)
    after.recover()
    return {p: after.pages[p].n for p in PAGES}


def undo_again(logged, times=4):
    """Leo's change is on disk and he never committed. Each recovery undoes it, the page is written, the power fails."""
    disk, log, _ = run((0, 0, 0, 1))
    seen = [disk["stock"].n]
    for _ in range(times):
        s = Interrupted(disk, log, 99)
        s.logs_undo = logged
        s.recover()
        s.write_back("stock")
        seen.append(disk["stock"].n)
    return seen


def redo_without_losers():
    """Leo changes the stock, then Noor does and commits; no page is written. Redo that leaves Leo's record out,
    against wal.py on the same log. Right is 8."""
    out = {}
    for skip in (False, True):
        s = wal.Store(fresh(), [])
        for step in (("Leo", "stock", -3), ("Noor", "stock", -2), ("Noor", "sold", 2)):
            s.change(*step)
        s.commit("Noor")
        after = wal.Store(s.disk, s.log)
        if skip:  # the redo pass on the committed records alone; recover() then finds every page up to date
            for r in s.log:
                if r.page and r.tx == "Noor":
                    after.pages[r.page].n += r.delta
                    after.pages[r.page].lsn = r.lsn
        after.recover()
        out["losersLeftOut" if skip else "allRepeated"] = after.pages["stock"].n
    return out


if __name__ == "__main__":
    print(json.dumps({"rules": every_crash(), "crashInRecovery": crash_in_recovery(),
                      "betweenFlushAndAnswer": between_flush_and_answer(),
                      "redoWithoutLosers": redo_without_losers(), "undoAgain": {"logged": undo_again(True), "notLogged": undo_again(False)}}, indent=1))
