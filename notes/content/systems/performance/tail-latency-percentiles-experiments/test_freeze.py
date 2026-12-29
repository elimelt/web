"""python3 test_freeze.py: checks freeze.py against an event-by-event replay."""
from collections import deque

from freeze import late, p99, waited


def replay():
    """The same server, stepped one millisecond at a time with a real queue."""
    queue, late, i, busy = deque(), [], 0, None
    for now in range(20000):
        if busy is not None:
            late.append(now - busy)
            busy = None
        if i < 1000 and now == 10 * i:
            queue.append(now)
            i += 1
        if queue and not 4000 <= now < 5000:
            busy = queue.popleft()
    return late


assert late == replay()
assert (p99(waited), p99(late)) == (1, 911)
assert sum(t > 1 for t in waited) == 1 and max(waited) == max(late) == 1001
print("ok", sum(t > 1 for t in late), "requests late")
