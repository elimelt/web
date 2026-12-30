class Lamport:
    def __init__(self, me, others, send):
        self.me, self.others = me, others
        self.send = send
        self.clock = 0
        # who is asking: their stamp
        self.line = {}
        # latest stamp from each, 0 = none
        self.heard = dict.fromkeys(others, 0)

    def request(self):
        self.clock += 1
        self.line[self.me] = self.clock
        for m in self.others:
            self.send(m, "request", self.clock)

    def receive(self, sender, kind, stamp):
        self.clock = max(self.clock, stamp) + 1
        self.heard[sender] = stamp
        if kind == "request":
            self.line[sender] = stamp
            self.send(sender, "ack", self.clock)
        elif kind == "release":
            del self.line[sender]

    def may_write(self):
        mine = (self.line[self.me], self.me)
        first = min((s, m) for m, s in self.line.items())
        return mine == first and all(
            (s, m) > mine for m, s in self.heard.items())

    def release(self):
        del self.line[self.me]
        self.clock += 1
        for m in self.others:
            self.send(m, "release", self.clock)
