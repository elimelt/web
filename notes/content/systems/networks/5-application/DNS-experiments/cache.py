"""A cache that forgets: records, and the time each may be used until."""
from typing import NamedTuple


class Record(NamedTuple):
    name: str
    ttl: int
    type: str
    data: str


class Cache:
    """The clock is set by hand."""

    def __init__(self):
        self.now = 0
        self.kept = {}
        # The hint every resolver is installed with. It never runs out here.
        self.kept[".", "NS"] = ("a.root-servers.net.", float("inf"))
        self.kept["a.root-servers.net.", "A"] = ("198.41.0.4", float("inf"))

    def get(self, name, kind):
        data, until = self.kept.get((name, kind), (None, 0))
        return data if self.now < until else None

    def put(self, r):
        self.kept[r.name, r.type] = (r.data, self.now + r.ttl)
