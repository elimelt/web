"""Two pages, a write-ahead log and crash recovery.

`disk` and `log` survive a crash. `pages` and `tail` are memory. flush() is where a real
store would call fsync. check_wal.py crashes this file at every point it can.
"""
from copy import deepcopy
from dataclasses import dataclass


@dataclass
class Page:
    n: int
    lsn: int = 0  # the last record this page has seen


@dataclass(frozen=True)
class Record:
    lsn: int
    tx: str
    page: str = ""  # a commit names no page
    delta: int = 0
    undoes: int = 0


class Store:
    def __init__(self, disk, log):
        self.disk, self.log = disk, log
        self.pages, self.tail = deepcopy(disk), []

    # --- running
    def append(self, *fields):
        lsn = len(self.log) + len(self.tail) + 1
        self.tail.append(Record(lsn, *fields))
        return lsn

    def change(self, tx, page, delta, undoes=0):
        lsn = self.append(tx, page, delta, undoes)
        self.pages[page].n += delta
        self.pages[page].lsn = lsn

    def flush(self):
        self.log += self.tail
        self.tail = []

    def commit(self, tx):
        self.append(tx)
        self.flush()
        return "done"

    def write_back(self, page):
        self.flush()
        self.disk[page] = deepcopy(self.pages[page])

    # --- after a crash
    def recover(self):
        kept = {r.tx for r in self.log if not r.page}
        # Redo what a page hasn't seen, finished or not.
        for r in self.log:
            p = self.pages.get(r.page)
            if p and p.lsn < r.lsn:
                p.n += r.delta
                p.lsn = r.lsn
        # Undo what never committed, newest first.
        undone = {r.undoes for r in self.log}
        for r in reversed(self.log):
            if not r.page or r.tx in kept or r.undoes:
                continue
            if r.lsn not in undone:
                self.change(r.tx, r.page, -r.delta, r.lsn)
        self.flush()
