"""What a server can run when each request is promised its memory at admission.

simulate_promise(reqs, budget, extra) replays (prompt, answer) pairs, all of
them waiting from the start, through a server with room for `budget` tokens of
K,V. One step writes one token for every running request.

- A request is admitted in order, when one free piece holds its text so far
  plus `extra` tokens, never more than max_len in all. With extra=None it gets
  exactly the room it will need, as if its length were known.
- Its room is the first free piece that is large enough, and never moves.
- A request that fills its room and isn't done gives the room up and goes back
  to the head of the queue. It keeps its text. Its K,V are computed again when
  it is admitted, with a new promise of `extra` tokens.

The averages are over the steps after which somebody is still waiting.
"""

from bisect import insort
from collections import deque


class FirstFit:
    """The free pieces of [0, total), sorted by address, as [start, end]."""

    def __init__(self, total):
        self.pieces = [[0, total]]

    def take(self, n):
        for i, (start, end) in enumerate(self.pieces):
            if end - start >= n:
                if end - start == n:
                    self.pieces.pop(i)
                else:
                    self.pieces[i][0] += n
                return start
        return None

    def give(self, start, n):
        insort(self.pieces, [start, start + n])
        i = self.pieces.index([start, start + n])
        if i + 1 < len(self.pieces) and self.pieces[i + 1][0] == start + n:
            self.pieces[i][1] = self.pieces.pop(i + 1)[1]
        if i and self.pieces[i - 1][1] == start:
            self.pieces[i - 1][1] = self.pieces.pop(i)[1]


def simulate_promise(reqs, budget, extra, max_len=8192, snapshot_at=None):
    # A request is [tokens so far, room, final length, prompt, address].
    waiting = deque([c, 0, c + g, c, 0] for c, g in reqs)
    running, memory = [], FirstFit(budget)
    steps = full_steps = sum_running = sum_used = sum_room = sent_back = read_again = 0
    snapshot = None
    while waiting or running:
        stay, back = [], []
        for r in running:
            if r[0] == r[1]:
                memory.give(r[4], r[1])
                back.append(r)
                sent_back += 1
                read_again += r[0]
                continue
            r[0] += 1
            if r[0] == r[2]:
                memory.give(r[4], r[1])
            else:
                stay.append(r)
        running = stay
        waiting.extendleft(reversed(back))
        while waiting:
            r = waiting[0]
            room = r[2] if extra is None else min(max_len, r[0] + extra)
            at = memory.take(room)
            if at is None:
                break
            r[1], r[4] = room, at
            running.append(waiting.popleft())
        steps += 1
        if steps == snapshot_at:
            snapshot = [[r[4], r[3], r[0] - r[3], r[1] - r[0]] for r in sorted(running, key=lambda r: r[4])]
        if waiting:
            full_steps += 1
            sum_running += len(running)
            sum_used += sum(r[0] for r in running)
            sum_room += sum(r[1] for r in running)
    n = full_steps or 1
    return {
        "running": sum_running / n,
        "used": sum_used / n / budget,
        "promised": (sum_room - sum_used) / n / budget,
        "sent_back": sent_back,
        "read_again": read_again,
        "steps": steps,
        "snapshot": snapshot,
    }
