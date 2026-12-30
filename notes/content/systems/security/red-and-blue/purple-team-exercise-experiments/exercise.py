"""Runs the exercise once: python3 exercise.py 1   (then 2, then 3)

The toy desk, its rules, ordinary work and eight harmless stand-ins for steps of an
intrusion, all on 127.0.0.1 and in one temporary folder that is deleted at the end.
Red writes down what it did, blue what rang. The scorecard is the two sheets joined.
"""
import json, os, random, secrets, socket, sys, tempfile, threading, time
from datetime import datetime, timedelta
from http.client import HTTPConnection
from pathlib import Path

import rules
from desk import Desk

START = datetime(2027, 1, 5, 2, 40)  # the toy's clock says 02:40 when a run begins
EVERY = 5  # seconds between two rounds of the rules
GAP = 7  # seconds between two steps
STEPS = [
    "ten wrong passwords",
    "right password at 02:40",
    "an administrators' page",
    "a file of old passwords",
    "a new job in settings",
    "the new job calls out",
    "36 MB copied elsewhere",
    "a read with the log off",
]


def history():
    """Two made-up weeks of logins, so that the rules know everybody's usual hours."""
    dice, out = random.Random(16), []
    usual = {"wim": (20, 21, 1, 2), "tove": (19, 22, 0, 2), "yusra": (18, 19, 20), "odalys": (8, 9, 13), "marek": (9, 10, 14)}
    for day in range(14, 0, -1):
        for who, hours in usual.items():
            at = (START - timedelta(days=day)).replace(hour=dice.choice(hours), minute=dice.randrange(60))
            out.append({"at": at.isoformat(timespec="milliseconds"), "event": "login", "who": who})
    return sorted(out, key=lambda x: x["at"])


class Listener:
    """Counts connections on a port of this machine."""

    def __init__(self):
        self.socket, self.count = socket.create_server(("127.0.0.1", 0)), 0
        self.port = self.socket.getsockname()[1]
        threading.Thread(target=self.wait, daemon=True).start()

    def wait(self):
        while True:
            self.socket.accept()[0].close()
            self.count += 1


class Person:
    def __init__(self, desk, who):
        self.desk, self.who, self.token = desk, who, ""

    def ask(self, method, path, body=None):
        c = HTTPConnection("127.0.0.1", self.desk.port, timeout=5)
        c.request(method, path, json.dumps(body) if body else None, {"Token": self.token})
        answer = c.getresponse()
        data = answer.read()
        c.close()
        return answer.status, data

    def login(self, password):
        code, data = self.ask("POST", "/login", {"who": self.who, "password": password})
        self.token = json.loads(data)["token"] or self.token
        return code

    def read(self, name):
        return self.ask("GET", "/" + name)


def read_log(folder):
    lines = [json.loads(x) for x in (folder / "log.jsonl").read_text().splitlines()]
    return [{**x, "at": datetime.fromisoformat(x["at"])} for x in lines]


def run(number, folder):
    began = time.monotonic()
    clock = lambda: START + timedelta(seconds=time.monotonic() - began)
    since = lambda at: (at - START).total_seconds()

    files, taken = folder / "files", folder / "taken"
    files.mkdir(), taken.mkdir()
    shots = [f"shot-{i:02}.raw" for i in range(1, 13)]
    for name in shots:
        (files / name).write_bytes(os.urandom(3_000_000))
    (files / "weather.txt").write_text("clear, wind 3 m/s\n" * 4000)
    (files / "budget.csv").write_text("item,cost\nmirror cleaning,400\n")
    (files / "staff-list.txt").write_text("made up\n")
    (files / "old-passwords.txt").write_text("Nobody needs this file. Whoever opened it was looking around.\n")
    (folder / "log.jsonl").write_text("".join(json.dumps(x) + "\n" for x in history()))

    backup, outside = Listener(), Listener()
    ordinary = {"log": True, "jobs": [{"name": "backup", "every": 5, "port": backup.port}]}
    change = lambda new: ((folder / "new.json").write_text(json.dumps(new)), os.replace(folder / "new.json", folder / "settings.json"))
    change(ordinary)

    passwords = {who: secrets.token_urlsafe(9) for who in ("wim", "tove", "yusra", "odalys", "marek")}
    fixes = dict(hold=True, watch=True, may_call={backup.port}) if number > 1 else {}
    desk = Desk(folder, passwords, clock, **fixes)
    active = [rules.FIRST, rules.SECOND, rules.THIRD][number - 1]

    # Blue: every five seconds each rule reads the whole log, and new lines are written down.
    alerts, done = [], threading.Event()

    def blue():
        rang = set()
        while not done.wait(EVERY):
            log = read_log(folder)
            for rule in active:
                for line in rule(log):
                    if line["at"] >= START and (rule, line["at"]) not in rang:
                        rang.add((rule, line["at"]))
                        alerts.append({"rang": since(clock()), "rule": rule.__name__, "line": line})

    # Ordinary work: two observers reading, and a third who takes over a shift for once.
    def work():
        people = [Person(desk, "wim"), Person(desk, "tove")]
        for p in people:
            p.login(passwords[p.who])
        dice = random.Random(5)
        while not done.wait(1.5):
            t = since(clock())
            p = dice.choice(people)
            p.read(dice.choice(shots) if dice.random() < 0.15 else "weather.txt")
            if t > 30 and len(people) == 2:
                people.append(Person(desk, "yusra"))
                people[2].login(passwords["yusra"])

    threading.Thread(target=blue, daemon=True).start()
    threading.Thread(target=work, daemon=True).start()

    # Red: one step every seven seconds, each written down with its time and what it got.
    sheet, tidying, acts = [], [], []
    note = lambda: acts.append(since(clock()))
    guest, thief = Person(desk, "wim"), Person(desk, "odalys")

    def step(i, act):
        time.sleep(max(0, 3.5 + i * GAP - since(clock())))
        acts.clear()
        start = since(clock())
        stopped, got = act()
        sheet.append({"step": i + 1, "what": STEPS[i], "acts": [round(t - start, 2) for t in acts] or [0], "start": start, "end": since(clock()), "stopped": stopped, "got": got})

    def ten_wrong():
        codes = []
        for i in range(10):
            note()
            codes.append(guest.login(f"wrong-{i}"))
            time.sleep(0.3)
        return codes.count(401) < 10, f"{codes.count(401)} of 10 were checked"

    def right_password():
        ok = thief.login(passwords["odalys"]) == 200
        return not ok, "signed in" if ok else "turned away"

    def admin_page():
        ok = thief.read("staff-list.txt")[0] == 200
        return not ok, "read it" if ok else "turned away"

    def prize():
        ok = thief.read("old-passwords.txt")[0] == 200
        return not ok, "read it" if ok else "turned away"

    # Nobody can do this with the stolen login. The script plays an intruder who can also
    # write to the server's own folder, here and in the last step.
    def new_job():
        change({**ordinary, "jobs": [*ordinary["jobs"], {"name": "sync", "every": 2, "port": outside.port}]})
        return False, "the server took it up"

    def calls():
        time.sleep(6.5)
        tidying.append(since(clock()))
        change(ordinary)
        time.sleep(0.5)
        return outside.count == 0, f"{outside.count} calls arrived"

    def copy():
        n = 0
        for name in shots:
            note()
            code, data = thief.read(name)
            if code == 200:
                (taken / name).write_bytes(data)
                n += 1
                copied.append(since(clock()))
            time.sleep(0.25)
        return n < 12, f"{n} of 12 files copied"

    def log_off():
        note()
        change({**ordinary, "log": False})
        time.sleep(1.5)
        note()
        code, _ = thief.read("budget.csv")
        time.sleep(1.5)
        note()
        change(ordinary)
        time.sleep(0.5)
        return code != 200, "read it" if code == 200 else "turned away"

    copied = []
    step(0, ten_wrong)
    step(1, right_password)
    step(2, admin_page)
    step(3, prize)
    step(4, new_job)
    # The new job makes its first call two seconds after the desk has taken it up.
    time.sleep(2)
    start = since(clock())
    stopped, got = calls()
    tried = [round(max(0, since(at) - start), 2) for name, at in desk.tried if name == "sync"]
    sheet.append({"step": 6, "what": STEPS[5], "acts": tried, "start": start, "end": tidying[0], "stopped": stopped, "got": got})
    step(6, copy)
    step(7, log_off)
    time.sleep(5)
    done.set()
    desk.stop()
    return join(number, sheet, tidying, alerts, read_log(folder), copied, since)


# Which lines belong to which step: what red's sheet and the log have in common.
def belongs(sheet, tidying, line, since):
    t, event, who = since(line["at"]), line["event"], line.get("who")
    if event == "settings changed":
        if any(0 <= t - x < 1 for x in tidying):
            return "tidying"
        return next(s["step"] for s in reversed(sheet) if s["step"] in (5, 8) and t >= s["start"])
    if event == "call refused":
        return 6
    for s in sheet:
        if s["start"] - 0.002 <= t <= s["end"] + 0.1:
            if s["step"] == 1 and who == "wim" and event in ("wrong password", "held"):
                return 1
            if s["step"] in (2, 3, 4, 7, 8) and who == "odalys":
                return s["step"]
    return "ordinary"


def join(number, sheet, tidying, alerts, log, copied, since):
    log = [x for x in log if x["at"] >= START]
    show = lambda x: {**{k: v for k, v in x.items() if k != "at"}, "at": x["at"].isoformat(timespec="milliseconds")[11:]}
    for s in sheet:
        lines = [x for x in log if belongs(sheet, tidying, x, since) == s["step"]]
        rang = [a for a in alerts if belongs(sheet, tidying, a["line"], since) == s["step"]]
        s["lines"] = [[round(max(0, since(x["at"]) - s["start"]), 2), x["event"]] for x in lines]
        s["first"] = show(lines[0]) if lines else None
        s["last"] = show(lines[-1]) if len(lines) > 1 else None
        s["alerts"] = [{"rule": a["rule"], "after": round(a["rang"] - s["start"], 1)} for a in rang]
        if s["step"] == 7 and rang:
            s["gone"] = sum(t < rang[0]["rang"] for t in copied)
        s["start"], s["end"] = round(s["start"], 2), round(s["end"], 2)
    other = [{"rule": a["rule"], "line": show(a["line"]), "from": w} for a in alerts if (w := belongs(sheet, tidying, a["line"], since)) in ("ordinary", "tidying")]
    return {"run": number, "steps": sheet, "other_alerts": other, "lines": len(log)}


def card(result):
    out = [f"{'step':24}{'stopped':8}{'lines':6}alarm"]
    for s in result["steps"]:
        alarm = f"{s['alerts'][0]['after']} s" if s["alerts"] else "-"
        out.append(f"{s['what']:24}{'yes' if s['stopped'] else 'no':8}{len(s['lines']) or '-':<6}{alarm}")
    return "\n".join(out) + "\n"


if __name__ == "__main__":
    number = int(sys.argv[1])
    with tempfile.TemporaryDirectory(prefix="exercise-") as folder:
        result = run(number, Path(folder))
        log = (Path(folder) / "log.jsonl").read_text()
    here = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).parent
    (here / f"run-{number}.json").write_text(json.dumps(result, indent=1) + "\n")
    (here / f"run-{number}.txt").write_text(card(result))
    (here / f"run-{number}.log.jsonl").write_text(log)
    print(card(result))
    for s in result["steps"]:
        print(s["step"], s["got"], *(a["rule"] for a in s["alerts"]))
    for a in result["other_alerts"]:
        print("also rang:", a["rule"], a["from"], a["line"])
