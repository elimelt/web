"""One user's requests: writes to the leader, reads from any follower.

A machine is a function that runs one SQL text and returns
its first column; positions.py has one that calls psql.

With synchronous_commit = off a write returns before its log record is on
disk, and HERE has to be pg_current_wal_insert_lsn() instead.
"""
import time

HERE = "pg_current_wal_lsn() - '0/0'"
DONE = "pg_last_wal_replay_lsn() - '0/0'"


class Session:
    def __init__(self, leader, patience=1.0):
        self.leader = leader
        self.patience = patience
        self.seen = 0

    def ask(self, machine, sql, position):
        rows = machine(sql)
        got = int(machine(f"select {position}")[0])
        self.seen = max(self.seen, got)
        return rows

    def write(self, sql):
        return self.ask(self.leader, sql, HERE)

    def read(self, follower, sql):
        give_up = time.monotonic() + self.patience
        while int(follower(f"select {DONE}")[0]) < self.seen:
            if time.monotonic() > give_up:
                raise TimeoutError("follower is behind")
            time.sleep(0.002)
        return self.ask(follower, sql, DONE)
