"""What a server can run when each request is promised its memory at admission.

simulate_promise(reqs, budget, extra) replays (prompt, answer) pairs, all of
them waiting from the start, through a server with room for `budget` tokens of
K,V. One step writes one token for every running request.

- A request is admitted in order, when room for its text so far plus `extra`
  tokens is free, never more than max_len in all. With extra=None it gets
  exactly the room it will need, as if its length were known.
- A request that fills its room and isn't done gives the room up and goes back
  to the head of the queue. It keeps its text. Its K,V are computed again when
  it is admitted, with a new promise of `extra` tokens.
- Free room counts as one pool, as if the free pieces always fitted together.
  That flatters promises: real pieces leave gaps.

The averages are over the steps after which somebody is still waiting.
"""

from collections import deque


def simulate_promise(reqs, budget, extra, max_len=8192, snapshot_at=None):
    # A request is [tokens so far, room, final length, prompt].
    waiting = deque([c, 0, c + g, c] for c, g in reqs)
    running, free = [], budget
    steps = full_steps = sum_running = sum_used = sent_back = read_again = 0
    snapshot = None
    while waiting or running:
        stay, back = [], []
        for r in running:
            if r[0] == r[1]:
                free += r[1]
                back.append(r)
                sent_back += 1
                read_again += r[0]
                continue
            r[0] += 1
            if r[0] == r[2]:
                free += r[1]
            else:
                stay.append(r)
        running = stay
        waiting.extendleft(reversed(back))
        while waiting:
            r = waiting[0]
            room = r[2] if extra is None else min(max_len, r[0] + extra)
            if room > free:
                break
            r[1] = room
            free -= room
            running.append(waiting.popleft())
        steps += 1
        if steps == snapshot_at:
            snapshot = [[r[3], r[0] - r[3], r[1] - r[0]] for r in running]
        if waiting:
            full_steps += 1
            sum_running += len(running)
            sum_used += sum(r[0] for r in running)
    return {
        "running": sum_running / full_steps if full_steps else 0.0,
        "used": sum_used / full_steps / budget if full_steps else 0.0,
        "sent_back": sent_back,
        "read_again": read_again,
        "steps": steps,
        "snapshot": snapshot,
    }
