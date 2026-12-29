#!/usr/bin/env python3
"""Runs each server in servers/ under every way of losing a call.

A client sends one payment up to three times, always with the same id, and
stops at the first reply. Ana starts with 100 and pays 30. Each send meets one
of these:

    ok        request and reply arrive
    request   the request is lost
    reply     the server does the work, the reply is lost
    crash@i   the server process ends just before the i-th line it would run

The server is a real process that ends itself with os._exit in a trace hook, and
`disk` is a SQLite file, so whatever survives a crash here did survive it.
A new process starts before the next send. Prints a summary and writes
break-servers.json, which the figure's test compares with its own model.

    python3 break_servers.py
"""
import contextlib
import json
import os
import pathlib
import sqlite3
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
SENDS = 3


class Disk:
    """A dictionary in a SQLite file. Each assignment is durable by itself."""

    def __init__(self, path):
        self.db = sqlite3.connect(path, isolation_level=None)
        self.db.execute("CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v INTEGER)")

    def __contains__(self, key):
        return self.db.execute("SELECT 1 FROM kv WHERE k = ?", [key]).fetchone() is not None

    def __getitem__(self, key):
        return self.db.execute("SELECT v FROM kv WHERE k = ?", [key]).fetchone()[0]

    def __setitem__(self, key, value):
        self.db.execute("INSERT INTO kv VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v", [key, value])

    @contextlib.contextmanager
    def transaction(self):
        self.db.execute("BEGIN IMMEDIATE")
        yield
        self.db.execute("COMMIT")


class Server:
    """The server file, running in a process of its own."""

    def __init__(self, source, path):
        to_child, self.requests = os.pipe()
        self.replies, to_parent = os.pipe()
        self.pid = os.fork()
        if self.pid == 0:
            os.close(self.requests)
            os.close(self.replies)
            self.run(source, path, os.fdopen(to_child), os.fdopen(to_parent, "w"))
            os._exit(0)
        os.close(to_child)
        os.close(to_parent)
        self.inbox = os.fdopen(self.replies)

    @staticmethod
    def run(source, path, requests, replies):
        space = {"disk": Disk(path)}
        exec(compile(source, "server", "exec"), space)
        for request in requests:
            crash_at = json.loads(request)
            lines = []

            def trace(frame, event, _):
                if frame.f_code.co_filename != "server":
                    return None
                if event == "line":
                    if len(lines) == crash_at:
                        print(json.dumps([None, lines]), file=replies, flush=True)
                        os._exit(9)
                    lines.append(frame.f_lineno)
                return trace

            sys.settrace(trace)
            result = space["pay"]("7f", "ana", 30)
            sys.settrace(None)
            print(json.dumps([result, lines]), file=replies, flush=True)

    def call(self, crash_at=None):
        os.write(self.requests, (json.dumps(crash_at) + "\n").encode())
        return json.loads(self.inbox.readline())

    def stop(self):
        os.close(self.requests)
        self.inbox.close()
        os.waitpid(self.pid, 0)


def play(source, faults):
    """One call under the given faults: the reply, Ana's balance, the lines run per send."""
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "disk.db")
        disk = Disk(path)
        disk["ana"] = 100
        server = Server(source, path)
        reply, traces = None, []
        for fault in faults:
            if fault == "request":
                traces.append([])
                continue
            crash = int(fault.split("@")[1]) if fault.startswith("crash") else None
            result, lines = server.call(crash)
            traces.append(lines)
            if crash is not None:
                server.stop()
                server = Server(source, path)
            elif fault == "ok":
                reply = result
                break
        server.stop()
        return reply, disk["ana"], traces


def schedules(source, before=()):
    """Every sequence of faults, with what came of it."""
    reply, balance, traces = play(source, (*before, "ok"))
    yield [*before, "ok"], reply, balance, traces
    ways = ["request", "reply", *(f"crash@{i}" for i in range(len(traces[-1])))]
    for fault in ways:
        faults = (*before, fault)
        if len(faults) < SENDS:
            yield from schedules(source, faults)
        else:
            yield list(faults), *play(source, faults)


def main():
    out = {}
    print("server  schedules  paid twice+  told paid, was not  gave up, paid  gave up, not paid")
    for file in sorted((HERE / "servers").glob("*.py")):
        runs = list(schedules(file.read_text()))
        out[file.stem] = runs
        count = [
            sum(b < 70 for _, _, b, _ in runs),
            sum(r is not None and b == 100 for _, r, b, _ in runs),
            sum(r is None and b == 70 for _, r, b, _ in runs),
            sum(r is None and b == 100 for _, r, b, _ in runs),
        ]
        print(f"{file.stem:<7} {len(runs):>9}  {count[0]:>11}  {count[1]:>18}  {count[2]:>13}  {count[3]:>17}")
        for faults, reply, balance, _ in runs:
            if (balance < 70 or (reply is not None and balance == 100)) and sum(f != "ok" for f in faults) == 1:
                print(f"        one fault is enough: {' '.join(faults)}: reply {reply}, balance {balance}")
    body = ",\n".join(f'"{k}": [\n' + ",\n".join(json.dumps(r, separators=(",", ":")) for r in v) + "\n]" for k, v in out.items())
    (HERE / "break-servers.json").write_text("{\n" + body + "\n}\n")


if __name__ == "__main__":
    main()
