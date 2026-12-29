"""One user's requests, answered by any machine.

A machine is a function that runs one SQL text and returns
its first column; positions.py has one that calls psql.
"""
import time

HERE = "pg_current_wal_lsn() - '0/0'"
DONE = "pg_last_wal_replay_lsn() - '0/0'"


class Session:
    def __init__(self, leader, patience=1.0):
        self.leader = leader
        self.patience = patience
        self.seen = 0

    def advance(self, position):
        self.seen = max(self.seen, int(position))

    def write(self, sql):
        self.leader(sql)
        self.advance(self.leader(f"select {HERE}")[0])

    def read(self, follower, sql):
        done = f"select {DONE}"
        give_up = time.monotonic() + self.patience
        while int(follower(done)[0]) < self.seen:
            if time.monotonic() > give_up:
                return self.leader(sql)
            time.sleep(0.002)
        rows = follower(sql)
        self.advance(follower(done)[0])
        return rows
