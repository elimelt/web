"""A toy sign-in service, held in memory, to see what each repair ends.

An intruder holds five things that belong to one user's account. Each
repair is tried alone on a fresh copy of the service, and then all of
them together. A second user, who has nothing to do with it, shows whom
else a repair signs out. Nothing here listens on a network. Standard library only.

    python3 still_works.py > still_works.txt
"""
import hashlib
import hmac
import json

HOUR = 3600


class Service:
    def __init__(self):
        self.users = {"wren": {"password": "old", "active": True},
                      "lark": {"password": "other", "active": True}}
        self.sessions = {"s-1": "wren", "s-2": "lark"}
        self.keys = {"k-1": "wren"}
        # New tokens are signed with the last key. All of them are accepted.
        self.signing_keys = [b"first"]
        self.now = 9 * HOUR

    def sign(self, body, key):
        raw = json.dumps(body, sort_keys=True).encode()
        return hmac.new(key, raw, hashlib.sha256).hexdigest()

    def token_for(self, user, hours):
        body = {"user": user, "until": self.now + hours * HOUR}
        return {"body": body, "mac": self.sign(body, self.signing_keys[-1])}

    # listing: start
    def by_session(self, sid):
        # Looked up. None if disabled.
        name = self.sessions.get(sid)
        return self.active(name)

    def by_token(self, token):
        # Only computed: no list is asked.
        body = token["body"]
        good = any(
            hmac.compare_digest(
                self.sign(body, k), token["mac"])
            for k in self.signing_keys)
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
        self.sessions = {s: u for s, u in self.sessions.items() if u != "wren"}

    def delete_keys(self):
        self.keys = {k: u for k, u in self.keys.items() if u != "wren"}

    def add_signing_key(self):
        self.signing_keys.append(b"second")

    def change_signing_key(self):
        self.signing_keys = [b"second"]

    def remove_added_account(self):
        self.users.pop("wren2", None)

    def disable_user(self):
        self.users["wren"]["active"] = False


HELD = ["password", "session", "key", "token", "added account"]
REPAIRS = ["new_password", "end_sessions", "delete_keys",
           "change_signing_key", "remove_added_account"]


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


def signs_out_others(repair):
    s, _ = broken_into()
    token = s.token_for("lark", 8)
    getattr(s, repair)()
    return not (s.by_session("s-2") and s.by_token(token))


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
        if r == "change_signing_key":
            line("add_signing_key", still_works(["add_signing_key"]))
        line(r, still_works([r]))
    line("disable_user", still_works(["disable_user"]))
    line("disable_user, 9 h later", still_works(["disable_user"], 9))
    line("those five together", still_works(REPAIRS))
    others = [r for r in [*REPAIRS, "add_signing_key", "disable_user"]
              if signs_out_others(r)]
    print("\nalso signs out a user who has nothing to do with it:", *others)
    for r in REPAIRS:
        rest = [x for x in REPAIRS if x != r]
        assert len(still_works(rest)) == 1, "leaving one out leaves one way in"
