from types import SimpleNamespace as Facts

from prefix_cache import PrefixCache


class EvictingCache(PrefixCache):
    def __init__(self, size, room, score):
        super().__init__(size)
        self.room, self.score = room, score
        # What is known about each block, by name.
        self.facts = {}

    def prefill(self, model, tokens, now, hold=0):
        result = super().prefill(model, tokens)
        for depth, name in enumerate(self.names(tokens)):
            new = Facts(uses=0, held=0, depth=depth)
            b = self.facts.setdefault(name, new)
            b.uses += 1
            b.last = now
            b.held = max(b.held, now + hold)
        while len(self.kv) > self.room:
            # A server keeps a queue instead of scanning.
            low = min(self.kv, key=self.rank)
            del self.kv[low], self.facts[low]
        return result

    def rank(self, name):
        return self.score(self.facts[name])


# The block with the lowest score goes first.
recent = lambda b: (b.last, -b.depth)
counted = lambda b: (b.uses, b.last, -b.depth)
asked = lambda b: (b.held, -b.depth)
