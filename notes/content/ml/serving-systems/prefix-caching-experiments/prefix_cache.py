from hashlib import sha256


class PrefixCache:
    def __init__(self, size):
        self.size = size  # in tokens
        self.kv = {}  # name -> K,V

    def names(self, tokens):
        n, name = self.size, None
        full = len(tokens) // n * n
        for i in range(0, full, n):
            both = name, tokens[i:i+n]
            data = repr(both).encode()
            name = sha256(data).digest()
            yield name

    def prefill(self, model, tokens):
        n, past = self.size, []
        # leave one token to run
        wanted = self.names(tokens[:-1])
        for name in wanted:
            if name not in self.kv:
                break
            past.append(self.kv[name])
        reused = len(past) * n
        rest = tokens[reused:]
        # new: the K,V of the rest
        logits, new = model(rest, past)
        every = self.names(tokens)
        for i, name in enumerate(every):
            j = i * n - reused
            if j >= 0:  # not stored yet
                self.kv[name] = new[j:j+n]
        return logits, reused
