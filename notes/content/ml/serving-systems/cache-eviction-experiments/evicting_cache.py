from types import SimpleNamespace as Facts

from prefix_cache import PrefixCache


class EvictingCache(PrefixCache):
    def __init__(self, size, room, score):
        super().__init__(size)
        self.room, self.score = room, score
        self.facts, self.now = {}, 0

    def prefill(self, model, tokens, returns=False):
        result = super().prefill(model, tokens)
        self.now += 1
        for depth, name in enumerate(self.names(tokens)):
            new = Facts(uses=0, depth=depth)
            b = self.facts.setdefault(name, new)
            b.uses += 1
            b.last, b.returns = self.now, returns
        while len(self.kv) > self.room:
            low = min(self.kv, key=self.rank)
            del self.kv[low], self.facts[low]
        return result

    def rank(self, name):
        return self.score(self.facts[name])


# The block with the lowest score goes first.
recent = lambda b: (b.last, -b.depth)
counted = lambda b: (b.uses, b.last, -b.depth)
protected = lambda b: (b.uses > 2, b.last, -b.depth)
told = lambda b: (b.returns, b.last, -b.depth)
