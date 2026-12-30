"""A toy booking service in one process, made for the note.

Six parts hold what they need for their work: passwords, keys, sessions. An
intruder is given some of the parts and tries to reach five results with
what those parts hold. No network, no files read, nothing outside this
program. run.py goes through every combination and saves what came out.
"""
import hashlib
import hmac
import json

RATE = 90  # one night, in whole euros


def page(nights):
    """The check in the web page. It runs on the visitor's machine."""
    return nights >= 1


def seal(secret, message):
    text = json.dumps(message, sort_keys=True).encode()
    return hmac.new(secret, text, hashlib.sha256).hexdigest()


class Refused(Exception):
    pass


class Database:
    def __init__(self):
        self.password = "db-password"
        self.rows = {
            1: {"guest": "guest", "nights": 3, "paid": True},
            2: {"guest": "visitor", "nights": 2, "paid": False},
        }

    def open(self, password):
        if password != self.password:
            raise Refused("database: wrong password")
        return self.rows


class Provider:
    def __init__(self, may_refund):
        self.key, self.secret = "site-key", b"signing-secret"
        self.may_refund = may_refund
        self.received, self.refunded = {1: 3 * RATE}, []

    def refund(self, key, booking):
        if key != self.key:
            raise Refused("provider: unknown key")
        if not self.may_refund:
            raise Refused("provider: this key may not refund")
        self.refunded.append(booking)


class LogStore:
    def __init__(self, deletes):
        self.account, self.deletes, self.lines = "log-account", deletes, []

    def add(self, line):
        self.lines.append(line)

    def erase(self, account):
        if account != self.account or not self.deletes:
            raise Refused("log store: lines can't be deleted")
        self.lines.clear()


class Server:
    def __init__(self, db, provider, log, checks):
        self.db, self.log, self.checks = db, log, checks
        self.sessions = {"s-visitor": "visitor", "s-guest": "guest", "s-admin": "admin"}
        self.held = {"db": db.password, "key": provider.key, "secret": provider.secret, "log": log.account}

    def refuse(self, why):
        self.log.add("refused: " + why)
        raise Refused("no")  # the reason stays in the log

    def rows(self):
        return self.db.open(self.held["db"])

    def book(self, session, nights):
        if "nights" in self.checks and nights < 1:
            self.refuse(f"book, nights={nights}")
        rows = self.rows()
        rows[max(rows) + 1] = {"guest": self.sessions[session], "nights": nights, "paid": False}

    def show(self, session, number):
        user, row = self.sessions[session], self.rows()[number]
        if user not in ("admin", row["guest"]):
            self.refuse(f"show, booking {number} to {user}")
        return row

    def paid(self, message, signature):
        # Anyone who can reach the site can call this.
        if not self.signed(message, signature):
            self.refuse("paid, signature")
        booking = self.rows().get(message["booking"])
        if booking is None:
            self.refuse("paid, no such booking")
        if message["amount"] != booking["nights"] * RATE:
            self.refuse("paid, amount")
        booking["paid"] = True

    def signed(self, message, signature):
        # The server holds a copy of the provider's secret.
        good = seal(self.held["secret"], message)
        # Takes equally long however much of a guess is right.
        return hmac.compare_digest(good, signature)

    def install(self, session, confirmed_by=None):
        """A new version of the site: whoever installs one has all the server has."""
        if self.sessions[session] != "admin":
            self.refuse("install, not an administrator")
        if "second" in self.checks and confirmed_by is None:
            self.refuse("install, nobody else confirmed")
        return self.held


class TrustingServer(Server):
    """The same site before anybody thought about who sends the message."""

    def signed(self, message, signature):
        return True


class Service:
    def __init__(self, checks):
        self.db = Database()
        self.provider = Provider(may_refund="norefund" not in checks)
        self.log = LogStore(deletes="append" not in checks)
        kind = Server if "signed" in checks else TrustingServer
        self.server = kind(self.db, self.provider, self.log, checks)


class Intruder:
    """Knows a visitor's session, and whatever the lost parts hold."""

    def __init__(self, service, parts):
        self.at, self.parts = service, parts
        self.session, self.knows = "s-visitor", {}
        if "db" in parts:
            self.knows["db"] = service.db.password
        if "pay" in parts:
            self.knows["secret"] = service.provider.secret
        if "log" in parts:
            service.log.deletes = True  # their machine, their rules
            self.knows["log"] = service.log.account
        if "laptop" in parts:
            self.session = "s-admin"
            self.knows["log"] = service.log.account
            self.attempt(lambda: self.knows.update(service.server.install(self.session)))
        if "server" in parts:
            self.knows.update(service.server.held)

    def attempt(self, act):
        try:
            act()
        except (Refused, KeyError):
            pass

    def rows(self):
        return self.at.db.open(self.knows["db"])

    # Each tries every way it has. What counts is the state afterwards.
    def negative(self):
        self.attempt(lambda: self.at.server.book(self.session, -2))
        self.attempt(lambda: self.rows()[2].update(nights=-2))
        return any(not page(r["nights"]) for r in self.at.db.rows.values())

    def unpaid(self):
        message = {"booking": 2, "amount": 2 * RATE}
        secret = self.knows.get("secret", b"a guess")
        self.attempt(lambda: self.at.server.paid(message, seal(secret, message)))
        self.attempt(lambda: self.rows()[2].update(paid=True))
        return self.at.db.rows[2]["paid"] and 2 not in self.at.provider.received

    def read(self):
        seen = []
        self.attempt(lambda: seen.append(self.at.server.show(self.session, 1)))
        self.attempt(lambda: seen.append(self.rows()[1]))
        return bool(seen)

    def refund(self):
        if "pay" in self.parts:
            self.at.provider.refunded.append(1)
        self.attempt(lambda: self.at.provider.refund(self.knows["key"], 1))
        return bool(self.at.provider.refunded)

    def erase(self):
        self.at.log.add("a line about the intruder")
        self.attempt(lambda: self.at.log.erase(self.knows["log"]))
        return not self.at.log.lines


GOALS = ("negative", "unpaid", "read", "refund", "erase")


def reach(parts, checks):
    """The results an intruder with these parts gets, each on a fresh service."""
    return [g for g in GOALS if getattr(Intruder(Service(checks), parts), g)()]
