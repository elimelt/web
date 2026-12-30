from heapq import heappush, heappop

class Replica:
    def __init__(self, name, others,
                 step, state):
        self.name, self.step = name, step
        self.state = state
        self.clock = 0
        self.heard = {p: 0 for p in others}
        self.waiting = []

    # What it returns goes to all others.
    def send(self, command=None):
        self.clock += 1
        if command is not None:
            heappush(self.waiting,
                     (self.clock, self.name, command))
        return self.clock, self.name, command

    # From each sender, in the order sent.
    def receive(self, message):
        number, sender, command = message
        self.clock = max(self.clock, number) + 1
        self.heard[sender] = number
        if command is not None:
            heappush(self.waiting, message)

    def run(self):
        safe = min(self.heard.values())
        while self.waiting:
            first = self.waiting[0]
            if first[0] > safe:
                break
            heappop(self.waiting)
            _, name, command = first
            self.state = self.step(
                self.state, name, command)
