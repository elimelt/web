import random


class Balancer:
    def __init__(self, servers, compare):
        self.servers = range(servers)
        self.compare = compare
        self.report([0] * servers)

    def report(self, held):
        self.reported = held
        self.sent = [0] * len(held)

    def load(self, server):
        return self.reported[server] + self.sent[server]

    def pick(self):
        seen = random.sample(self.servers, self.compare)
        best = min(seen, key=self.load)
        self.sent[best] += 1
        return best
