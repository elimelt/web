import random
from fractions import Fraction


def lottery(tickets, rng=random):
    draw = rng.randrange(sum(tickets.values()))
    for task, n in tickets.items():
        if draw < n:
            return task
        draw -= n


class Stride:
    def __init__(self):
        self.now = Fraction(0)
        self.tickets = {}
        self.due = {}

    def run(self):
        task = min(self.due, key=self.due.get)
        self.due[task] += Fraction(1, self.tickets[task])
        self.now += Fraction(1, sum(self.tickets.values()))
        return task

    def join(self, task, n, wait=None):
        if wait is None:
            wait = Fraction(1, n)
        self.tickets[task] = n
        self.due[task] = self.now + wait

    def leave(self, task):
        del self.tickets[task]
        return self.due.pop(task) - self.now
