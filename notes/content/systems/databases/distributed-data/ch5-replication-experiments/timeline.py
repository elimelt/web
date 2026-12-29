"""session.py, with the timeline its position was taken on as well.

PostgreSQL numbers its logs, and a server on a later one keeps
a history file that says where the earlier ones ended. A
follower gets that file before it follows a new log, so once it has come as
far as `seen` on the new log, it has the file too.

If a write raises Lost, it may have been carried out.

Needs the right to call pg_ls_waldir() and pg_read_file().
"""
import re

from session import Session

NEWEST = """select max(name) from pg_ls_waldir()
            where name like '%.history'"""


def history(machine):
    """Its timeline, and where the earlier ones ended."""
    name = machine(NEWEST)[0]
    if not name:
        return 1, {}
    rows = machine(f"select pg_read_file('pg_wal/{name}')")
    found = re.findall(r"^(\d+)\t(\w+)/(\w+)", "\n".join(rows), re.M)
    return int(name[:8], 16), {
        int(line): int(high + low.zfill(8), 16)
        for line, high, low in found
    }


class Lost(Exception):
    pass


class DatedSession(Session):
    line = 1

    def check(self, machine):
        line, ends = history(machine)
        if line == self.line:
            return
        if self.line not in ends:
            raise TimeoutError("not on our log")
        end = ends[self.line]
        self.line = line
        if self.seen > end:
            # The logs agree up to end.
            self.seen = end
            raise Lost

    def read(self, follower, sql):
        self.check(follower)
        return super().read(follower, sql)

    def ask(self, machine, sql, position):
        self.check(machine)
        rows = machine(sql)
        got = int(machine(f"select {position}")[0])
        # It may have been promoted since the first check.
        self.check(machine)
        self.seen = max(self.seen, got)
        return rows
