"""One replica of a group, and what a shard's move puts in the logs."""


class Replica:
    # Paxos has every replica of a group
    # run the same entries in one order.

    def __init__(self, shards):
        self.data = {s: {} for s in shards}
        self.since = {s: 0 for s in shards}
        self.sent = {}

    def put(self, shard, key, value):
        if shard not in self.data:
            return "ask again"
        self.data[shard][key] = value
        return "ok"

    # A group finishes the moves of one
    # version before it starts the next.

    def give(self, shard, version):
        move = shard, version
        if move not in self.sent:
            self.sent[move] = self.data.pop(shard)
        return self.sent[move]

    def take(self, shard, version, kept):
        if version > self.since.get(shard, 0):
            self.since[shard] = version
            self.data[shard] = dict(kept)
