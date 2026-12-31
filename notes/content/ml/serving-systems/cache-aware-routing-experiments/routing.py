"""The rule from the note, in plain Python, and the servers it chooses from."""
from collections import OrderedDict

BLOCK = 512   # tokens
SPEED = 5000  # tokens a server reads in a second
ROOM = 5000   # blocks a server can keep


def choose(servers, prompt, now, price):
    """The server with the highest match minus price times queue."""

    def score(server):
        queue = server.seconds_queued(now) * SPEED / BLOCK
        return server.matched(prompt) - price * queue, -server.free_at

    return max(servers, key=score)


class Server:
    def __init__(self):
        self.cache = OrderedDict()  # names of blocks, least recently used first
        self.free_at = 0.0

    def seconds_queued(self, now):
        return max(0.0, self.free_at - now)

    def matched(self, prompt):
        """Blocks of the prompt found here, from its beginning."""
        for k, name in enumerate(prompt):
            if name not in self.cache:
                return k
        return len(prompt)

    def read(self, prompt, tokens, now):
        """Queue a prompt. Returns the tokens reused and when it will be read."""
        reused = min(self.matched(prompt) * BLOCK, (tokens - 1) // BLOCK * BLOCK)
        self.free_at = max(now, self.free_at) + (tokens - reused) / SPEED
        for name in reversed(prompt):  # so that a prompt's end is dropped first
            self.cache[name] = True
            self.cache.move_to_end(name)
        while len(self.cache) > ROOM:
            self.cache.popitem(last=False)
        return reused, self.free_at
