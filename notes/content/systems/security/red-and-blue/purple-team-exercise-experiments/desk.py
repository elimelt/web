"""A toy file desk for a made-up observatory, built to be exercised.

It listens on 127.0.0.1 only, keeps everything in the one folder it is given,
and its jobs can do nothing but open a connection to a port on this machine.
"""
import hashlib, hmac, json, secrets, socket, threading, time
from collections import defaultdict
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


def slow_hash(password, salt):
    return hashlib.scrypt(password.encode(), salt=salt, n=2**12, r=8, p=1)


class Desk:
    """hold, watch and may_call are the three changes made between the runs."""

    def __init__(self, folder, passwords, clock, hold=False, watch=False, may_call=None):
        self.folder, self.clock = Path(folder), clock
        self.hold, self.watch, self.may_call = hold, watch, may_call
        self.salt = secrets.token_bytes(16)
        self.people = {who: slow_hash(p, self.salt) for who, p in passwords.items()}
        self.sessions, self.wrong = {}, defaultdict(list)
        self.lock, self.running = threading.Lock(), True
        self.settings = self.read_settings()
        self.due, self.tried = {}, []
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), handler(self))
        self.server.daemon_threads = True
        self.port = self.server.server_port
        for work in (self.server.serve_forever, self.look_after):
            threading.Thread(target=work, daemon=True).start()

    def stop(self):
        self.running = False
        self.server.shutdown()

    def read_settings(self):
        return json.loads((self.folder / "settings.json").read_text())

    def log(self, event, always=False, **more):
        if self.settings["log"] or always:
            line = json.dumps({"at": self.clock().isoformat(timespec="milliseconds"), "event": event, **more})
            with self.lock, open(self.folder / "log.jsonl", "a") as f:
                f.write(line + "\n")

    def login(self, who, password):
        now = time.monotonic()
        self.wrong[who] = [t for t in self.wrong[who] if now - t < 60]
        if self.hold and len(self.wrong[who]) >= 5:
            self.log("held", who=who)
            return 429, None
        if who not in self.people or not hmac.compare_digest(self.people[who], slow_hash(password, self.salt)):
            self.wrong[who].append(now)
            self.log("wrong password", who=who)
            return 401, None
        token = secrets.token_urlsafe(16)
        self.sessions[token] = who
        self.log("login", who=who)
        return 200, token

    def read(self, who, name):
        files = self.folder / "files"
        if name == "staff-list.txt" and who != "marek":
            self.log("refused", who=who, file=name)
            return 403, b""
        if name not in {f.name for f in files.iterdir()}:
            return 404, b""
        data = (files / name).read_bytes()
        self.log("read", who=who, file=name, bytes=len(data))
        return 200, data

    def look_after(self):
        """Four times a second: take up changed settings and run the jobs that are due."""
        while self.running:
            new = self.read_settings()
            if new != self.settings:
                if self.watch:
                    self.log("settings changed", always=True, now=new)
                self.settings = new
            for job in self.settings["jobs"]:
                due = self.due.setdefault(job["name"], time.monotonic() + job["every"])
                if time.monotonic() >= due:
                    self.due[job["name"]] = due + job["every"]
                    self.call(job)
            time.sleep(0.25)

    def call(self, job):
        self.tried.append((job["name"], self.clock()))
        if self.may_call is not None and job["port"] not in self.may_call:
            self.log("call refused", job=job["name"], port=job["port"])
            return
        socket.create_connection(("127.0.0.1", job["port"]), timeout=1).close()


def handler(desk):
    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            form = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            code, token = desk.login(form["who"], form["password"])
            self.answer(code, json.dumps({"token": token}).encode())

        def do_GET(self):
            who = desk.sessions.get(self.headers.get("Token", ""))
            self.answer(*(desk.read(who, self.path.removeprefix("/")) if who else (401, b"")))

        def answer(self, code, body):
            self.send_response(code)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *_):
            pass

    return Handler
