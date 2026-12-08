"""Replays the chunk schedule of allreduce_bench.py on small integers, in one
process, and writes every intermediate grid as a test fixture for the
figure's model (quartz-site/plugins/mdx/test/ring-allreduce.fixture.json).

  python3 ring_reference.py > ../../../../quartz-site/plugins/mdx/test/ring-allreduce.fixture.json
"""

import json


def initial(w, c):
    return 1 + (5 * w + 3 * c + w * c) % 9


def ring(n):
    buf = [[initial(w, c) for c in range(n)] for w in range(n)]
    states = [[row[:] for row in buf]]
    for s in range(n - 1):  # same indices as Worker.ring
        sent = [buf[r][(r - s) % n] for r in range(n)]
        for r in range(n):
            left = (r - 1) % n
            buf[r][(r - s - 1) % n] += sent[left]
        states.append([row[:] for row in buf])
    for s in range(n - 1):
        sent = [buf[r][(r + 1 - s) % n] for r in range(n)]
        for r in range(n):
            left = (r - 1) % n
            buf[r][(r - s) % n] = sent[left]
        states.append([row[:] for row in buf])
    return states


def ps(n):
    buf = [[initial(w, c) for c in range(n)] for w in range(n)]
    states = [[row[:] for row in buf]]
    for w in range(1, n):  # same order as Worker.ps
        for c in range(n):
            buf[0][c] += buf[w][c]
    states.append([row[:] for row in buf])
    for w in range(1, n):
        buf[w] = buf[0][:]
    states.append([row[:] for row in buf])
    return states


print(json.dumps({str(n): {"ring": ring(n), "ps": ps(n)} for n in range(2, 7)}))
