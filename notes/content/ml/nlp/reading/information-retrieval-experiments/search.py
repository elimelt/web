import re
from collections import Counter, defaultdict
from math import log


def words(text):
    return re.findall(r"[a-z0-9]+", text.lower())


class Index:
    def __init__(self, docs, words=words):
        self.words, self.length = words, {}
        self.lists = defaultdict(dict)
        for doc, text in docs.items():
            counts = Counter(words(text))
            self.length[doc] = counts.total()
            for word, n in counts.items():
                self.lists[word][doc] = n
        self.mean = sum(self.length.values()) / len(docs)

    def search(self, query, k1=0.9, b=0.4):
        N, score = len(self.length), defaultdict(float)
        for word in self.words(query):
            found = self.lists.get(word, {})
            df = len(found)
            rarity = log(1 + (N - df + 0.5) / (df + 0.5))
            for doc, n in found.items():
                size = self.length[doc] / self.mean
                slow = k1 * (1 - b + b * size)
                score[doc] += rarity * n / (n + slow)
        return sorted(score, key=score.get, reverse=True)
