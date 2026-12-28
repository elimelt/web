from hashlib import sha256


class PrefixCache:
    def __init__(self, size):
        self.size = size                    # tokens per block
        self.kv = {}                        # name -> K,V of one block

    def names(self, tokens):
        name = None
        for i in range(0, len(tokens) - self.size + 1, self.size):
            name = sha256(repr((name, tokens[i:i + self.size])).encode()).digest()
            yield name

    def prefill(self, model, tokens):
        past = []
        for name in self.names(tokens[:-1]):        # leave one token to run
            if name not in self.kv:
                break
            past.append(self.kv[name])
        reused = len(past) * self.size
        logits, new = model(tokens[reused:], past)  # K,V of the tokens it ran
        for i, name in enumerate(self.names(tokens)):
            j = i * self.size - reused
            if j >= 0:
                self.kv[name] = new[j:j + self.size]
        return logits, reused
