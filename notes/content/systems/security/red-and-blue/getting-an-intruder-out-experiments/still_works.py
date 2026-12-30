"""A toy sign-in service, held in memory, to see what each repair ends.

An intruder holds five things that belong to one user's account. Each
repair is tried alone on a fresh copy of the service, and then all of
them together. Nothing here listens on a network. Standard library only.

    python3 still_works.py > still_works.txt
"""
import hashlib
import hmac
import json

HOUR = 3600


class Service:
    def __init__(self):
        self.users = {"wren": {"password": "old", "active": True}}
        self.sessions = {"s-1": "wren"}
        self.keys = {"k-1": "wren"}
        self.signing_key = b"first"
        self.now = 9 * HOUR

    def sign(self, body):
        raw = json.dumps(body, sort_keys=True).encode()
        return hmac.new(self.signing_key, raw, hashlib.sha256).hexdigest()

    def token_for(self, user, hours):
        body = {"user": user, "until": self.now + hours * HOUR}
        return {"body": body, "mac": self.sign(body)}

    # listing: start
    def by_session(self, sid):
        # Looked up on every request.
        name = self.sessions.get(sid)
        return self.active(name)

    def by_token(self, token):
        # Only computed: no list is asked.
        body = token["body"]
        good = hmac.compare_digest(
            self.sign(body), token["mac"])
        fresh = body["until"] > self.now
        if good and fresh:
            return body["user"]
    # listing: end

    def by_key(self, key):
        return self.active(self.keys.get(key))

    def by_password(self, name_and_word):
        name, word = name_and_word
        user = self.users.get(name)
        if user and user["password"] == word:
            return self.active(name)

    def who(self, kind, shown):
        """The user this request acts as, or None."""
        return getattr(self, "by_" + kind)(shown)

    def active(self, name):
        user = self.users.get(name)
        return name if user and user["active"] else None

    # The repairs. Each does one thing.
    def new_password(self):
        self.users["wren"]["password"] = "new"

    def end_sessions(self):
        self.sessions.clear()

    def delete_keys(self):
        self.keys.clear()

    def new_signing_key(self):
        self.signing_key = b"second"

    def remove_added_account(self):
        self.users.pop("wren2", None)

    def disable_user(self):
        self.users["wren"]["active"] = False


HELD = ["password", "session", "key", "token", "added account"]
REPAIRS = ["new_password", "end_sessions", "delete_keys",
           "new_signing_key", "remove_added_account"]


def broken_into():
    """The service after the intruder has been at it, and what they hold."""
    s = Service()
    s.users["wren2"] = {"password": "theirs", "active": True}
    return s, {
        "password": ("password", ("wren", "old")),
        "session": ("session", "s-1"),
        "key": ("key", "k-1"),
        "token": ("token", s.token_for("wren", 8)),
        "added account": ("password", ("wren2", "theirs")),
    }


def still_works(repairs, hours_later=0):
    s, held = broken_into()
    before = [n for n, (kind, shown) in held.items() if s.who(kind, shown)]
    assert before == HELD, "everything works before the repair"
    for r in repairs:
        getattr(s, r)()
    s.now += hours_later * HOUR
    return [n for n, (kind, shown) in held.items() if s.who(kind, shown)]


if __name__ == "__main__":
    def line(label, left):
        marks = ["works" if h in left else "-" for h in HELD]
        print(f"{label:<28}" + "".join(f"{m:<15}" for m in marks).rstrip())

    print(f"{'repair':<28}" + "".join(f"{h:<15}" for h in HELD).rstrip())
    line("none", still_works([]))
    for r in REPAIRS:
        line(r, still_works([r]))
    line("disable_user", still_works(["disable_user"]))
    line("disable_user, 9 h later", still_works(["disable_user"], 9))
    line("the first five together", still_works(REPAIRS))
    for r in REPAIRS:
        rest = [x for x in REPAIRS if x != r]
        assert len(still_works(rest)) == 1, "leaving one out leaves one way in"
