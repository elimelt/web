class RicartAgrawala:
    def __init__(self, me, others, send):
        self.me, self.others = me, others
        self.send = send
        self.clock = 0
        self.mine = None  # my request, if I have one
        self.missing = set()
        self.owed = []

    def request(self):
        self.clock += 1
        self.mine = (self.clock, self.me)
        self.missing = set(self.others)
        for m in self.others:
            self.send(m, "request", self.clock)

    def receive(self, sender, kind, stamp):
        self.clock = max(self.clock, stamp) + 1
        if kind == "reply":
            self.missing.remove(sender)
        elif self.mine and self.mine < (stamp, sender):
            self.owed.append(sender)
        else:
            self.send(sender, "reply", self.clock)

    def may_write(self):
        return not self.missing

    def release(self):
        self.mine = None
        for m in self.owed:
            self.send(m, "reply", self.clock)
        self.owed = []
