"""An order for tasks with dependencies, and a schedule for workers.

after[v] lists the tasks that must wait for v. Every task is a key.
"""

import heapq


def order(after):
    waits = {v: 0 for v in after}
    for v in after:
        for w in after[v]:
            waits[w] += 1

    ready = [v for v in after if waits[v] == 0]
    done = []
    while ready:
        v = ready.pop()
        done.append(v)
        for w in after[v]:
            waits[w] -= 1
            if waits[w] == 0:
                ready.append(w)

    if len(done) < len(after):
        raise ValueError("there is a cycle")
    return done


def schedule(after, hours, workers, tasks):
    """The same loop with a clock. A free worker takes the first
    task on the list `tasks` that can start. Tasks that end at the
    same moment are all counted off before anyone picks again.
    Returns each task's start and the time the last one ends."""
    place = {v: i for i, v in enumerate(tasks)}
    waits = {v: 0 for v in after}
    for v in after:
        for w in after[v]:
            waits[w] += 1

    ready = [(place[v], v) for v in after if waits[v] == 0]
    heapq.heapify(ready)
    running, start, now = [], {}, 0
    while ready or running:
        while ready and len(running) < workers:
            _, v = heapq.heappop(ready)
            start[v] = now
            heapq.heappush(running, (now + hours[v], v))
        now = running[0][0]
        while running and running[0][0] == now:
            _, v = heapq.heappop(running)
            for w in after[v]:
                waits[w] -= 1
                if waits[w] == 0:
                    heapq.heappush(ready, (place[w], w))
    return start, now


def chains(after, hours):
    """Hours from the start of v to the end of the longest chain it heads."""
    left = {}
    for v in reversed(order(after)):
        left[v] = hours[v] + max((left[w] for w in after[v]), default=0)
    return left


def longest_first(after, hours):
    left = chains(after, hours)
    return sorted(after, key=lambda v: (-left[v], v))
