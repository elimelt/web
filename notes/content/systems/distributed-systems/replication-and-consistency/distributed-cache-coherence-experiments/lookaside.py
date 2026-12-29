"""A look-aside cache that remembers who is filling a key."""


class Cache:
    def __init__(self):
        self.value = {}
        self.token = {}  # key: (number, time it runs out)
        self.last = 0

    def get(self, key, now):
        if key in self.value:
            return self.value[key], None
        _, until = self.token.get(key, (0, 0))
        if now < until:
            return None, None  # someone is on it, ask again
        self.last += 1
        self.token[key] = self.last, now + 10
        return None, self.last

    def set(self, key, value, token):
        if self.token.get(key, (0, 0))[0] != token:
            return False
        self.value[key] = value
        del self.token[key]
        return True

    def delete(self, key):
        self.value.pop(key, None)
        self.token.pop(key, None)
