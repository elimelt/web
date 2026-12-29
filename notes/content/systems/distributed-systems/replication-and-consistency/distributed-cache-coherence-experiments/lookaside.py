"""A look-aside cache that remembers who is filling a key."""
from secrets import randbits

WAIT = "someone is on it, ask again"


class Cache:
    def __init__(self):
        self.value = {}
        self.token = {}  # key: (token, when it runs out)

    def get(self, key, now):
        if key in self.value:
            return self.value[key], None
        _, until = self.token.get(key, (None, 0))
        if now < until:
            return None, WAIT
        # Random, so that none comes back after a restart
        token = randbits(64)
        self.token[key] = token, now + 10
        return None, token

    def set(self, key, value, token):
        valid, _ = self.token.get(key, (None, 0))
        if valid is None or valid != token:
            return False
        self.value[key] = value
        del self.token[key]
        return True

    def delete(self, key):
        self.value.pop(key, None)
        self.token.pop(key, None)
