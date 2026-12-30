"""Runs follow.py against a small fake API server.

The server keeps a log of numbered writes, cuts its old end at random, closes
watches at random and answers a watch from before the cut as kube-apiserver
does: status 200, then one ERROR event with code 410. The client's copy has to
equal the server's state every time a watch has delivered all there is.

    python3 follow_test.py
"""
import random
import re

from follow import follow


class Done(Exception):
    pass


class Fake:
    def __init__(self, seed, copy):
        self.rng = random.Random(seed)
        self.copy = copy
        self.rev, self.cut, self.log, self.now = 100, 0, [], {}
        self.rounds = self.expired = self.checked = self.lists = 0
        for _ in range(5):
            self.write()

    def write(self):
        self.rev += 1 + self.rng.randrange(4)  # other types write too
        name = self.rng.choice("abcd")
        obj = {"metadata": {"name": name, "resourceVersion": str(self.rev)}}
        if name in self.now and self.rng.random() < 0.4:
            del self.now[name]
            self.log.append((self.rev, "DELETED", obj))
        else:
            self.log.append((self.rev, "MODIFIED" if name in self.now else "ADDED", obj))
            self.now[name] = obj

    def get(self, path):
        if "watch=1" not in path:
            self.lists += 1
            return {"items": list(self.now.values()), "metadata": {"resourceVersion": str(self.rev)}}
        return self.watch(int(re.search(r"resourceVersion=(\d+)", path)[1]))

    def watch(self, at):
        self.rounds += 1
        if self.rounds > 60:
            raise Done
        # The client was away: the log grows, and sometimes its old end goes.
        for _ in range(self.rng.randrange(6)):
            self.write()
        if self.rng.random() < 0.2:
            self.cut = self.rev - self.rng.randrange(8)
        if at + 1 < self.cut:
            self.expired += 1
            message = "The resourceVersion for the provided watch is too old."
            yield {"type": "ERROR", "object": {"code": 410, "reason": "Expired", "message": message}}
            return
        for rev, kind, obj in self.log:
            if rev <= at:
                continue
            if self.rng.random() < 0.15:
                return  # the connection breaks between two events
            yield {"type": kind, "object": obj}
        assert self.copy == self.now, (self.copy, self.now)
        self.checked += 1
        yield {"type": "BOOKMARK", "object": {"metadata": {"resourceVersion": str(self.rev)}}}


checked = expired = 0
for seed in range(400):
    copy = {}
    server = Fake(seed, copy)
    try:
        follow(server.get, copy)
    except Done:
        pass
    assert server.lists == server.expired + 1, "one list to start, and one for each 410"
    checked += server.checked
    expired += server.expired
assert checked > 5000 and expired > 500, (checked, expired)
print(f"{checked} times level with the server, {expired} times too old and listed again")
