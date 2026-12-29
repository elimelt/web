"""K,V memory in blocks, as the note prints it.

A request has a length in tokens and a table of block numbers. `free` is a
list of block numbers that nobody uses. test_promises.py runs these functions
on real requests against kvsim.py, a separate simulator.
"""

BLOCK = 16


def place(table, token):
    return table[token // BLOCK] * BLOCK + token % BLOCK


def write_tokens(running, waiting, free):
    # One token each, the oldest request first.
    for r in list(running):
        if not r.table:
            # Sent back a moment ago.
            break
        if r.length % BLOCK == 0:
            # Its last block is full.
            while not free:
                newest = running.pop()
                free.extend(newest.table)
                newest.table = []
                waiting.appendleft(newest)
            if not r.table:
                # It was the newest itself.
                break
            r.table.append(free.pop())
        r.length += 1


def admit(running, waiting, free, spare):
    while waiting:
        r = waiting[0]
        need = -(-r.length // BLOCK)
        if len(free) - need < spare:
            break
        r.table = [free.pop() for _ in range(need)]
        running.append(waiting.popleft())
