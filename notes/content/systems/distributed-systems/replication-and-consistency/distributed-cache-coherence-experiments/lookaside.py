"""A cache that knows who is filling a key."""
from secrets import randbits
from time import monotonic

WAIT = "someone is on it, ask again"
NOBODY = None, 0


class Cache:
    def __init__(self, clock=monotonic):
        self.clock = clock
        self.value = {}
        # key: (token, when it runs out)
        self.token = {}

    def get(self, key):
        if key in self.value:
            return self.value[key], None
        now = self.clock()
        _, until = self.token.get(key, NOBODY)
        if now < until:
            return None, WAIT
        # Random, so that none comes back
        # after a restart
        token = randbits(64)
        self.token[key] = token, now + 10
        return None, token

    def set(self, key, value, token):
        valid, _ = self.token.get(key, NOBODY)
        if valid is None or valid != token:
            return False
        self.value[key] = value
        del self.token[key]
        return True

    def delete(self, key):
        self.value.pop(key, None)
        self.token.pop(key, None)
