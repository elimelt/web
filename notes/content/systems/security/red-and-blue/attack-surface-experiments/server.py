"""A toy login server for the note "Attack surface and information disclosure".

It speaks a protocol of its own (one line in, one line out), listens on this
machine only, and has three versions of the same check. Usage:
    python3 server.py <version> <rounds> <folder> [port]
"""

import hashlib
import hmac
import os
import socketserver
import sqlite3
import sys
import time

WELCOME = "yes: welcome"
REFUSED = "no: wrong name or password"
ROUNDS = 600_000
db = None


def slow_hash(password, salt):
    return hashlib.pbkdf2_hmac(
        "sha256", password.encode(), salt, ROUNDS)


def find(name):
    return db.execute(
        "SELECT salt, hash FROM accounts WHERE name = ?",
        (name,)).fetchone()


def matches(password, account):
    salt, stored = account
    return hmac.compare_digest(slow_hash(password, salt), stored)


# --- first version ---
def first(name, password):
    account = find(name)
    if not account:
        return REFUSED
    if not matches(password, account):
        count_failure(name)
        return REFUSED
    return WELCOME


# --- second version ---
# Random bytes: no password is known to give this hash.
NOBODY = (os.urandom(16), os.urandom(32))


def second(name, password):
    account = find(name) or NOBODY
    if not matches(password, account):
        count_failure(name)
        return REFUSED
    return WELCOME


def count_failure(name):
    db.execute(
        "UPDATE accounts SET failures = failures + 1"
        " WHERE name = ?", (name,))
    db.commit()


# --- third version ---
def third(name, password):
    account = find(name) or NOBODY
    if not matches(password, account):
        note_failure(name)
        return REFUSED
    return WELCOME


def note_failure(name):
    db.execute(
        "INSERT INTO failures VALUES (?, ?)",
        (name, time.time()))
    db.commit()


def open_store(folder, names, password="correct horse"):
    """Accounts in SQLite, as a small service would keep them."""
    global db
    db = sqlite3.connect(os.path.join(folder, "accounts.db"))
    db.execute("PRAGMA journal_mode = WAL")
    db.execute("PRAGMA synchronous = NORMAL")
    db.execute("CREATE TABLE accounts (name TEXT PRIMARY KEY, salt BLOB,"
               " hash BLOB, failures INTEGER)")
    db.execute("CREATE TABLE failures (name TEXT, at REAL)")
    for name in names:
        salt = os.urandom(16)
        db.execute("INSERT INTO accounts VALUES (?, ?, ?, 0)",
                   (name, salt, slow_hash(password, salt)))
    db.commit()


class Handler(socketserver.StreamRequestHandler):
    def handle(self):
        line = self.rfile.readline(200).decode("utf-8", "replace")
        name, _, password = line.strip().partition(" ")
        answer = self.server.check(name, password)
        self.wfile.write((answer + "\n").encode())
        self.server.log.write(
            f"{time.time():.3f} source={self.client_address[0]}"
            f" name={name!r} {answer.split(':')[0]}\n")


class Server(socketserver.TCPServer):
    allow_reuse_address = True
    request_queue_size = 64


def main():
    global ROUNDS
    version, ROUNDS, folder = sys.argv[1], int(sys.argv[2]), sys.argv[3]
    port = int(sys.argv[4]) if len(sys.argv) > 4 else 0
    with open(os.path.join(folder, "names.txt")) as f:
        open_store(folder, f.read().split())
    server = Server(("127.0.0.1", port), Handler)
    server.check = {"first": first, "second": second, "third": third}[version]
    server.log = open(os.path.join(folder, "server.log"), "w", buffering=1)
    print(server.server_address[1], flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
