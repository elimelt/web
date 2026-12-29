"""The two schedulers printed in the note. check_link_sharing.py tests them.
They are written to be read: advance looks through all busy flows each time."""
from collections import deque
from heapq import heappop, heappush


class FairQueue:
    def __init__(self, rate):
        self.rate = rate
        self.now = 0.0
        # bytes given to each busy flow
        self.clock = 0.0
        # flow -> its last number
        self.last = {}
        # flows on the fluid link
        self.busy = set()
        self.waiting = []
        self.count = 0

    def advance(self, t):
        while self.busy:
            f = min(self.busy, key=self.last.get)
            need = (self.last[f] - self.clock) * len(self.busy)
            if self.now + need / self.rate > t:
                break
            self.now += need / self.rate
            self.clock = self.last[f]
            self.busy.remove(f)
        if self.busy:
            gone = (t - self.now) * self.rate
            self.clock += gone / len(self.busy)
        self.now = t

    def arrive(self, t, flow, size, packet):
        self.advance(t)
        start = max(self.last.get(flow, 0), self.clock)
        self.last[flow] = start + size
        self.busy.add(flow)
        # of equal numbers, the first to come goes first
        self.count += 1
        entry = (self.last[flow], self.count, packet)
        heappush(self.waiting, entry)

    def send(self):
        return heappop(self.waiting)[2]


class RoundRobin:
    def __init__(self, quantum):
        self.quantum = quantum
        # flows with packets waiting
        self.circle = deque()
        # flow -> packet sizes, oldest first
        self.queue = {}
        self.saved = {}

    def arrive(self, flow, size):
        if flow not in self.queue:
            self.queue[flow] = deque()
            self.saved[flow] = 0
            self.circle.append(flow)
        self.queue[flow].append(size)

    def turn(self):
        flow = self.circle.popleft()
        queue, sent = self.queue[flow], []
        self.saved[flow] += self.quantum
        while queue and queue[0] <= self.saved[flow]:
            self.saved[flow] -= queue[0]
            sent.append(queue.popleft())
        if queue:
            self.circle.append(flow)
        else:
            # nothing is kept while idle
            del self.queue[flow], self.saved[flow]
        return flow, sent
