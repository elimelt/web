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

    def give(self, shard, version):
        newer = version > self.since.get(shard, 0)
        if newer and shard in self.data:
            kept = self.data.pop(shard)
            self.sent[shard, version] = kept
        return self.sent[shard, version]

    def take(self, shard, version, kept):
        if version > self.since.get(shard, 0):
            self.since[shard] = version
            self.data[shard] = dict(kept)
